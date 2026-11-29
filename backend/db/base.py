import os
import re
import time
import sqlite3
from datetime import datetime, timezone
from typing import Dict, Any, Optional, Tuple
from contextlib import contextmanager

try:
    import psycopg2
    import psycopg2.extras
    import psycopg2.pool
    PSYCOPG2_AVAILABLE = True
except ImportError:
    PSYCOPG2_AVAILABLE = False


def _iso_ts(val) -> str:
    """Formats naive DB timestamps/datetimes as explicit UTC ISO-8601 strings so JS Date() parses them consistently."""
    if val is None:
        return ""
    if isinstance(val, datetime):
        if val.tzinfo is None:
            val = val.replace(tzinfo=timezone.utc)
        return val.isoformat()
    s = str(val)
    if re.match(r"^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$", s):
        return s.replace(" ", "T") + "+00:00"
    return s


def _parse_utc_dt(val) -> Optional[datetime]:
    """Parses a DB timestamp/string into an aware UTC datetime for safe cross-DB comparisons."""
    if val is None:
        return None
    if isinstance(val, datetime):
        return val.replace(tzinfo=timezone.utc) if val.tzinfo is None else val.astimezone(timezone.utc)
    s = str(val).strip()
    if not s:
        return None
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(s)
        return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
    except Exception:
        for fmt in ("%Y-%m-%d %H:%M:%S.%f", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
            try:
                return datetime.strptime(s, fmt).replace(tzinfo=timezone.utc)
            except Exception:
                pass
        return None


class BaseDatabase:
    def __init__(self, db_url_or_path: Optional[str] = None):
        target = db_url_or_path or os.environ.get("DATABASE_URL") or os.environ.get("QUESTION_BANK_DB", "questions.db")

        self._metadata_cache: Optional[Dict[str, Any]] = None
        self._metadata_cache_time: float = 0.0
        self._metadata_ttl: float = 300.0  # 5 minutes in-memory cache
        self.pool = None

        if target.startswith("postgres://") or target.startswith("postgresql://"):
            if not PSYCOPG2_AVAILABLE:
                raise RuntimeError("psycopg2 is required for PostgreSQL connections. Run 'pip install psycopg2-binary'.")
            self.is_postgres = True
            url = re.sub(r"^postgres://", "postgresql://", target)
            url = re.sub(r"-pooler\.", ".", url)
            self.db_url = url
            self.db_path = None
            try:
                self.pool = psycopg2.pool.ThreadedConnectionPool(minconn=1, maxconn=25, dsn=self.db_url)
            except Exception as e:
                print(f"[Warning] Failed to initialize ThreadedConnectionPool: {e}")
                self.pool = None
        else:
            self.is_postgres = False
            self.db_url = None
            self.db_path = target

        self.init_db()

    def close(self):
        """Cleanly closes PostgreSQL connection pool on shutdown."""
        if self.pool is not None:
            try:
                self.pool.closeall()
            except Exception:
                pass
            self.pool = None

    def invalidate_metadata_cache(self):
        """Invalidates in-memory metadata cache upon data modification."""
        self._metadata_cache = None
        self._metadata_cache_time = 0.0

    @contextmanager
    def get_connection(self):
        """Context manager providing a resilient database connection with auto-closing, health checks, and retry."""
        if self.is_postgres:
            conn = None
            last_err = None
            for attempt in range(3):
                is_new_conn = False
                try:
                    if self.pool is not None:
                        try:
                            conn = self.pool.getconn()
                        except Exception:
                            conn = psycopg2.connect(self.db_url)
                            is_new_conn = True

                        is_healthy = False
                        if getattr(conn, "closed", 1) == 0:
                            try:
                                with conn.cursor() as cur:
                                    cur.execute("SELECT 1")
                                is_healthy = True
                            except Exception:
                                is_healthy = False

                        if not is_healthy:
                            if not is_new_conn and self.pool is not None:
                                try:
                                    self.pool.putconn(conn, close=True)
                                except Exception:
                                    pass
                            conn = psycopg2.connect(self.db_url)
                            is_new_conn = True
                    else:
                        conn = psycopg2.connect(self.db_url)
                        is_new_conn = True
                    break
                except Exception as e:
                    last_err = e
                    if attempt == 2:
                        raise last_err
                    time.sleep(0.15 * (2 ** attempt))

            try:
                yield conn
            except Exception:
                if conn and getattr(conn, "closed", 1) == 0:
                    try:
                        conn.rollback()
                    except Exception:
                        pass
                raise
            finally:
                if conn:
                    if self.pool is not None and not is_new_conn:
                        try:
                            if getattr(conn, "closed", 1) == 0:
                                self.pool.putconn(conn)
                            else:
                                self.pool.putconn(conn, close=True)
                        except Exception:
                            pass
                    else:
                        try:
                            conn.close()
                        except Exception:
                            pass
        else:
            conn = sqlite3.connect(self.db_path, timeout=30.0)
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA journal_mode = WAL")
            conn.execute("PRAGMA foreign_keys = ON")
            try:
                yield conn
            finally:
                conn.close()

    def _get_cursor(self, conn):
        if self.is_postgres:
            return conn.cursor(cursor_factory=psycopg2.extras.DictCursor)
        return conn.cursor()

    def _format_query(self, query: str) -> str:
        """Translates '?' parameter markers to '%s' if running on PostgreSQL."""
        if self.is_postgres:
            return query.replace("?", "%s")
        return query

    def _bool_val(self, val: bool):
        return bool(val) if self.is_postgres else int(bool(val))

    def _row_keys(self, r) -> set:
        """Materializes row column names into a reusable set (safe for psycopg2 DictRow whose .keys() is a one-shot iterator)."""
        if hasattr(r, "keys"):
            return set(r.keys())
        return set()

    def _row_to_dict(self, r) -> Dict[str, Any]:
        """Safely converts sqlite3.Row or psycopg2 DictRow to a plain Python dict."""
        if isinstance(r, dict) and not hasattr(r, "_index"):
            return dict(r)
        return {k: r[k] for k in self._row_keys(r)}

    @staticmethod
    def _actor_label(actor: Optional[Dict[str, Any]]) -> Tuple[Optional[int], str]:
        if not isinstance(actor, dict):
            return None, ""
        uid = actor.get("user_id") or actor.get("id")
        try:
            uid_int = int(uid) if uid is not None else None
        except (TypeError, ValueError):
            uid_int = None
        uname = (actor.get("username") or "").strip()
        dname = (actor.get("display_name") or "").strip()
        if dname and uname and dname.lower() != uname.lower():
            label = f"{dname} (@{uname})"
        elif uname:
            label = f"@{uname}"
        else:
            label = dname
        return uid_int, label

    def init_db(self):
        """Initializes table schema, columns, and indexes if they do not exist."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            pk_def = "SERIAL PRIMARY KEY" if self.is_postgres else "INTEGER PRIMARY KEY AUTOINCREMENT"
            bool_true = "TRUE" if self.is_postgres else "1"
            bool_false = "FALSE" if self.is_postgres else "0"

            cursor.execute(f"""
            CREATE TABLE IF NOT EXISTS questions (
                id {pk_def},
                question_text TEXT NOT NULL,
                normalized_text TEXT NOT NULL UNIQUE,
                subject TEXT DEFAULT '',
                topic TEXT DEFAULT '',
                frequency INTEGER DEFAULT 1,
                sources TEXT NOT NULL DEFAULT '[]',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            """)
            cursor.execute(f"""
            CREATE TABLE IF NOT EXISTS users (
                id {pk_def},
                username VARCHAR(100) UNIQUE NOT NULL,
                display_name VARCHAR(150) NOT NULL,
                password_hash VARCHAR(255) NOT NULL,
                salt VARCHAR(64) NOT NULL,
                role VARCHAR(20) NOT NULL DEFAULT 'teacher',
                is_active BOOLEAN NOT NULL DEFAULT {bool_true},
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            """)
            cursor.execute(f"""
            CREATE TABLE IF NOT EXISTS exams (
                id {pk_def},
                exam_code VARCHAR(50) UNIQUE NOT NULL,
                title VARCHAR(300) NOT NULL,
                subject VARCHAR(200) DEFAULT '',
                duration_minutes INTEGER NOT NULL DEFAULT 60,
                deadline TIMESTAMP NOT NULL,
                total_marks REAL NOT NULL DEFAULT 0.0,
                instructions TEXT DEFAULT '',
                status VARCHAR(20) NOT NULL DEFAULT 'active',
                created_by INTEGER DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            """)
            cursor.execute(f"""
            CREATE TABLE IF NOT EXISTS exam_questions (
                id {pk_def},
                exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
                question_id INTEGER DEFAULT NULL REFERENCES questions(id) ON DELETE SET NULL,
                question_order INTEGER NOT NULL DEFAULT 1,
                question_text TEXT NOT NULL,
                marks REAL NOT NULL DEFAULT 1.0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            """)
            cursor.execute(f"""
            CREATE TABLE IF NOT EXISTS exam_submissions (
                id {pk_def},
                exam_id INTEGER NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
                student_name VARCHAR(150) NOT NULL,
                roll_number VARCHAR(100) NOT NULL,
                section VARCHAR(50) DEFAULT '',
                submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                time_taken_seconds INTEGER DEFAULT 0,
                status VARCHAR(20) NOT NULL DEFAULT 'submitted',
                total_score REAL DEFAULT NULL,
                feedback TEXT DEFAULT '',
                graded_by INTEGER DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
                graded_at TIMESTAMP DEFAULT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(exam_id, roll_number)
            );
            """)
            cursor.execute(f"""
            CREATE TABLE IF NOT EXISTS exam_submission_answers (
                id {pk_def},
                submission_id INTEGER NOT NULL REFERENCES exam_submissions(id) ON DELETE CASCADE,
                question_id INTEGER NOT NULL REFERENCES exam_questions(id) ON DELETE CASCADE,
                typed_answer TEXT DEFAULT '',
                image_data TEXT DEFAULT '',
                marks_awarded REAL DEFAULT NULL,
                feedback TEXT DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            """)
            cursor.execute("""
            CREATE TABLE IF NOT EXISTS user_sessions (
                token_hash VARCHAR(64) PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                ip_address VARCHAR(64) DEFAULT '',
                user_agent TEXT DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                last_active_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                expires_at TIMESTAMP NOT NULL
            );
            """)
            cursor.execute(f"""
            CREATE TABLE IF NOT EXISTS audit_logs (
                id {pk_def},
                actor_user_id INTEGER DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
                actor_username VARCHAR(100) NOT NULL DEFAULT '',
                actor_display_name VARCHAR(150) NOT NULL DEFAULT '',
                actor_role VARCHAR(20) NOT NULL DEFAULT '',
                category VARCHAR(50) NOT NULL,
                action VARCHAR(80) NOT NULL,
                entity_type VARCHAR(50) DEFAULT '',
                entity_id INTEGER DEFAULT NULL,
                summary TEXT NOT NULL DEFAULT '',
                diff_json TEXT DEFAULT '',
                snapshot_json TEXT DEFAULT '',
                ip_address VARCHAR(64) DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            """)

            migrations = {
                "questions": [
                    ("class_level", "TEXT DEFAULT ''"),
                    ("question_type", "TEXT DEFAULT ''"),
                    ("difficulty", "TEXT DEFAULT ''"),
                    ("default_marks", "REAL DEFAULT NULL"),
                    ("needs_review", f"BOOLEAN DEFAULT {bool_false}"),
                    ("review_reason", "TEXT DEFAULT ''"),
                    ("updated_by", "INTEGER DEFAULT NULL"),
                    ("updated_by_name", "VARCHAR(150) DEFAULT ''"),
                    ("approved_by", "INTEGER DEFAULT NULL"),
                    ("approved_by_name", "VARCHAR(150) DEFAULT ''"),
                    ("approved_at", "TIMESTAMP DEFAULT NULL"),
                ],
                "exams": [
                    ("class_level", "VARCHAR(100) DEFAULT ''"),
                    ("institute_name", "VARCHAR(200) DEFAULT 'The Squire''s Way'"),
                ],
                "exam_questions": [
                    ("section_title", "VARCHAR(200) DEFAULT ''"),
                ],
                "exam_submissions": [
                    ("is_emergency", f"BOOLEAN DEFAULT {bool_false}"),
                    ("emergency_hash", "VARCHAR(100) DEFAULT NULL"),
                ],
            }

            if self.is_postgres:
                for table, cols in migrations.items():
                    for col_name, col_def in cols:
                        cursor.execute(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {col_name} {col_def};")
            else:
                for table, cols in migrations.items():
                    cursor.execute(f"PRAGMA table_info({table});")
                    existing = {r[1] for r in cursor.fetchall()}
                    for col_name, col_def in cols:
                        if col_name not in existing:
                            cursor.execute(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_def};")

            indexes = [
                "CREATE INDEX IF NOT EXISTS idx_questions_normalized ON questions(normalized_text);",
                "CREATE INDEX IF NOT EXISTS idx_questions_subject ON questions(subject);",
                "CREATE INDEX IF NOT EXISTS idx_questions_topic ON questions(topic);",
                "CREATE INDEX IF NOT EXISTS idx_questions_frequency ON questions(frequency);",
                "CREATE INDEX IF NOT EXISTS idx_questions_class_level ON questions(class_level);",
                "CREATE INDEX IF NOT EXISTS idx_questions_type ON questions(question_type);",
                "CREATE INDEX IF NOT EXISTS idx_questions_difficulty ON questions(difficulty);",
                "CREATE INDEX IF NOT EXISTS idx_questions_needs_review ON questions(needs_review);",
                "CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);",
                "CREATE INDEX IF NOT EXISTS idx_exams_code ON exams(exam_code);",
                "CREATE INDEX IF NOT EXISTS idx_exams_status ON exams(status);",
                "CREATE INDEX IF NOT EXISTS idx_exams_created_at ON exams(created_at);",
                "CREATE INDEX IF NOT EXISTS idx_exam_questions_exam_id ON exam_questions(exam_id);",
                "CREATE INDEX IF NOT EXISTS idx_exam_questions_order ON exam_questions(exam_id, question_order);",
                "CREATE INDEX IF NOT EXISTS idx_exam_submissions_exam_id ON exam_submissions(exam_id);",
                "CREATE INDEX IF NOT EXISTS idx_exam_submissions_roll ON exam_submissions(exam_id, roll_number);",
                "CREATE INDEX IF NOT EXISTS idx_exam_submissions_status ON exam_submissions(status);",
                "CREATE INDEX IF NOT EXISTS idx_sub_answers_sub_id ON exam_submission_answers(submission_id);",
                "CREATE INDEX IF NOT EXISTS idx_sub_answers_q_id ON exam_submission_answers(question_id);",
                "CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);",
                "CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON user_sessions(expires_at);",
                "CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);",
                "CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_user_id);",
                "CREATE INDEX IF NOT EXISTS idx_audit_logs_category ON audit_logs(category);",
                "CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);",
            ]
            for idx_sql in indexes:
                cursor.execute(idx_sql)

            conn.commit()
