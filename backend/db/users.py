from datetime import datetime, timezone, timedelta
from typing import List, Dict, Any, Optional

from backend.db.base import _iso_ts, _parse_utc_dt


class UsersMixin:
    """User accounts and DB-persisted rolling session repository."""

    def create_user(
        self,
        username: str,
        display_name: str,
        password_hash: str,
        salt: str,
        role: str = "teacher"
    ) -> int:
        """Creates a new user record, preserving exact trimmed username case."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            clean_username = username.strip()
            clean_name = display_name.strip() or clean_username
            clean_role = role.strip().lower() if role.strip().lower() in ("admin", "teacher") else "teacher"

            cursor.execute(
                self._format_query("SELECT id FROM users WHERE LOWER(username) = LOWER(?)"),
                (clean_username,),
            )
            if cursor.fetchone():
                raise ValueError(f"Username '{clean_username}' already exists.")

            if self.is_postgres:
                query = """
                    INSERT INTO users (username, display_name, password_hash, salt, role, is_active)
                    VALUES (%s, %s, %s, %s, %s, TRUE)
                    RETURNING id
                """
                cursor.execute(query, (clean_username, clean_name, password_hash, salt, clean_role))
                user_id = cursor.fetchone()[0]
            else:
                query = """
                    INSERT INTO users (username, display_name, password_hash, salt, role, is_active)
                    VALUES (?, ?, ?, ?, ?, 1)
                """
                cursor.execute(query, (clean_username, clean_name, password_hash, salt, clean_role))
                user_id = cursor.lastrowid

            conn.commit()
            return user_id

    @staticmethod
    def _row_to_user_dict(row) -> Dict[str, Any]:
        return {
            "id": row["id"],
            "username": row["username"],
            "display_name": row["display_name"],
            "password_hash": row["password_hash"],
            "salt": row["salt"],
            "role": row["role"],
            "is_active": bool(row["is_active"]),
            "created_at": str(row["created_at"]),
            "updated_at": str(row["updated_at"]),
        }

    def get_user_by_username(self, username: str, case_sensitive: bool = True) -> Optional[Dict[str, Any]]:
        """Retrieves a user by username (case-sensitive by default)."""
        clean_username = username.strip()
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            where = "WHERE username = ?" if case_sensitive else "WHERE LOWER(username) = LOWER(?)"
            query = self._format_query(
                f"SELECT id, username, display_name, password_hash, salt, role, is_active, created_at, updated_at FROM users {where}"
            )
            cursor.execute(query, (clean_username,))
            row = cursor.fetchone()
            if not row:
                return None
            if case_sensitive and row["username"] != clean_username:
                return None
            return self._row_to_user_dict(row)

    def get_user_by_id(self, user_id: int) -> Optional[Dict[str, Any]]:
        """Retrieves a user by ID."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            query = self._format_query("""
                SELECT id, username, display_name, password_hash, salt, role, is_active, created_at, updated_at
                FROM users
                WHERE id = ?
            """)
            cursor.execute(query, (user_id,))
            row = cursor.fetchone()
            return self._row_to_user_dict(row) if row else None

    def list_users(self) -> List[Dict[str, Any]]:
        """Lists all registered users with live active session counts and last activity timestamp."""
        now_utc = datetime.now(timezone.utc)
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute("SELECT id, username, display_name, role, is_active, created_at, updated_at FROM users ORDER BY id ASC")
            rows = cursor.fetchall()

            session_stats: Dict[int, Dict[str, Any]] = {}
            try:
                cursor.execute("SELECT user_id, last_active_at, expires_at FROM user_sessions")
                for sr in cursor.fetchall():
                    exp_dt = _parse_utc_dt(sr["expires_at"])
                    if exp_dt is None or exp_dt <= now_utc:
                        continue
                    uid = int(sr["user_id"])
                    entry = session_stats.setdefault(uid, {"count": 0, "last_active_dt": None, "last_active_raw": None})
                    entry["count"] += 1
                    la_dt = _parse_utc_dt(sr["last_active_at"])
                    if la_dt and (entry["last_active_dt"] is None or la_dt > entry["last_active_dt"]):
                        entry["last_active_dt"] = la_dt
                        entry["last_active_raw"] = sr["last_active_at"]
            except Exception:
                pass

            return [
                {
                    "id": r["id"],
                    "username": r["username"],
                    "display_name": r["display_name"],
                    "role": r["role"],
                    "is_active": bool(r["is_active"]),
                    "active_sessions": session_stats.get(int(r["id"]), {}).get("count", 0),
                    "last_active_at": _iso_ts(session_stats.get(int(r["id"]), {}).get("last_active_raw")) or None,
                    "created_at": _iso_ts(r["created_at"]),
                    "updated_at": _iso_ts(r["updated_at"]),
                }
                for r in rows
            ]

    def update_user_profile(
        self,
        user_id: int,
        display_name: Optional[str] = None,
        role: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        """Updates a user's display name and/or role."""
        updates = ["updated_at = CURRENT_TIMESTAMP"]
        params: List[Any] = []
        if display_name is not None:
            clean_name = display_name.strip()
            if not clean_name:
                raise ValueError("Display name cannot be empty.")
            updates.append("display_name = ?")
            params.append(clean_name)
        if role is not None:
            clean_role = role.strip().lower()
            if clean_role not in ("admin", "teacher"):
                raise ValueError("Role must be 'admin' or 'teacher'.")
            updates.append("role = ?")
            params.append(clean_role)
        if len(updates) == 1:
            return self.get_user_by_id(user_id)

        params.append(user_id)
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(
                self._format_query(f"UPDATE users SET {', '.join(updates)} WHERE id = ?"),
                params,
            )
            conn.commit()
            if cursor.rowcount <= 0:
                return None
        return self.get_user_by_id(user_id)

    def set_user_active(self, user_id: int, is_active: bool) -> Optional[Dict[str, Any]]:
        """Activates or suspends a user account without erasing historical records."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(
                self._format_query("UPDATE users SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?"),
                (self._bool_val(is_active), user_id),
            )
            conn.commit()
            if cursor.rowcount <= 0:
                return None
        return self.get_user_by_id(user_id)

    def count_active_admins(self) -> int:
        """Counts active administrator accounts."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            q = (
                "SELECT COUNT(*) FROM users WHERE role = 'admin' AND is_active = TRUE"
                if self.is_postgres
                else "SELECT COUNT(*) FROM users WHERE role = 'admin' AND is_active = 1"
            )
            cursor.execute(q)
            res = cursor.fetchone()
            return int(res[0]) if res else 0

    def update_user_password(self, user_id: int, password_hash: str, salt: str) -> bool:
        """Updates user password hash and salt."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            query = self._format_query("""
                UPDATE users
                SET password_hash = ?, salt = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            """)
            cursor.execute(query, (password_hash, salt, user_id))
            conn.commit()
            return cursor.rowcount > 0

    def delete_user(self, user_id: int) -> bool:
        """Deletes a user by ID."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(self._format_query("DELETE FROM users WHERE id = ?"), (user_id,))
            conn.commit()
            return cursor.rowcount > 0

    def count_users(self) -> int:
        """Returns the total number of users."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute("SELECT COUNT(*) FROM users")
            res = cursor.fetchone()
            return res[0] if res else 0

    # ================= Persistent DB Session Management =================

    def create_session_record(
        self,
        token_hash: str,
        user_id: int,
        ttl_seconds: int = 86400,
        ip_address: str = "",
        user_agent: str = "",
    ) -> None:
        now_dt = datetime.now(timezone.utc)
        exp_dt = now_dt + timedelta(seconds=ttl_seconds)
        now_str = now_dt.strftime("%Y-%m-%d %H:%M:%S")
        exp_str = exp_dt.strftime("%Y-%m-%d %H:%M:%S")
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            if self.is_postgres:
                cursor.execute(
                    """
                    INSERT INTO user_sessions (token_hash, user_id, ip_address, user_agent, created_at, last_active_at, expires_at)
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (token_hash) DO UPDATE SET
                        last_active_at = EXCLUDED.last_active_at,
                        expires_at = EXCLUDED.expires_at
                    """,
                    (token_hash, user_id, ip_address[:64], user_agent[:300], now_str, now_str, exp_str),
                )
            else:
                cursor.execute(
                    """
                    INSERT OR REPLACE INTO user_sessions (token_hash, user_id, ip_address, user_agent, created_at, last_active_at, expires_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (token_hash, user_id, ip_address[:64], user_agent[:300], now_str, now_str, exp_str),
                )
            conn.commit()

    def get_session_record(
        self,
        token_hash: str,
        extend_seconds: int = 86400,
        touch_interval_seconds: int = 300,
    ) -> Optional[Dict[str, Any]]:
        """
        Loads an active DB session, enforces user.is_active + expiry, and throttles
        rolling last_active_at writes so normal page browsing avoids extra DB writes.
        """
        now_dt = datetime.now(timezone.utc)
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            q = self._format_query("""
                SELECT s.token_hash, s.user_id, s.created_at, s.last_active_at, s.expires_at,
                       u.username, u.display_name, u.role, u.is_active
                FROM user_sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token_hash = ?
            """)
            cursor.execute(q, (token_hash,))
            row = cursor.fetchone()
            if not row:
                return None

            exp_dt = _parse_utc_dt(row["expires_at"])
            is_active = bool(row["is_active"])
            if not is_active or exp_dt is None or exp_dt <= now_dt:
                cursor.execute(self._format_query("DELETE FROM user_sessions WHERE token_hash = ?"), (token_hash,))
                conn.commit()
                return None

            last_dt = _parse_utc_dt(row["last_active_at"])
            should_touch = (
                last_dt is None
                or touch_interval_seconds <= 0
                or (now_dt - last_dt).total_seconds() >= touch_interval_seconds
            )
            if should_touch:
                now_str = now_dt.strftime("%Y-%m-%d %H:%M:%S")
                new_exp_str = (now_dt + timedelta(seconds=extend_seconds)).strftime("%Y-%m-%d %H:%M:%S")
                cursor.execute(
                    self._format_query("UPDATE user_sessions SET last_active_at = ?, expires_at = ? WHERE token_hash = ?"),
                    (now_str, new_exp_str, token_hash),
                )
                conn.commit()

            return {
                "user_id": int(row["user_id"]),
                "username": row["username"],
                "display_name": row["display_name"],
                "role": row["role"],
                "is_active": True,
                "created_at": _iso_ts(row["created_at"]),
                "last_active": now_dt.timestamp(),
            }

    def delete_session_by_hash(self, token_hash: str) -> bool:
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(self._format_query("DELETE FROM user_sessions WHERE token_hash = ?"), (token_hash,))
            conn.commit()
            return cursor.rowcount > 0

    def delete_sessions_for_user(self, user_id: int, exclude_token_hash: Optional[str] = None) -> int:
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            if exclude_token_hash:
                cursor.execute(
                    self._format_query("DELETE FROM user_sessions WHERE user_id = ? AND token_hash != ?"),
                    (user_id, exclude_token_hash),
                )
            else:
                cursor.execute(self._format_query("DELETE FROM user_sessions WHERE user_id = ?"), (user_id,))
            conn.commit()
            return cursor.rowcount

    def delete_all_sessions(self) -> int:
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute("DELETE FROM user_sessions")
            conn.commit()
            return cursor.rowcount
