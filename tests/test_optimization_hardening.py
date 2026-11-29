import os
import tempfile
from datetime import datetime, timezone
import psycopg2.extras
import pytest

from backend.database import Database


@pytest.fixture
def temp_db():
    with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as tf:
        path = tf.name
    db = Database(path)
    yield db
    db.close()
    try:
        if os.path.exists(path):
            os.remove(path)
    except Exception:
        pass


def test_batch_upsert_inserts_intra_batch_and_existing_merges(temp_db):
    first = temp_db.batch_upsert_questions(
        [
            {
                "question_text": "Define Newton's second law.",
                "normalized_text": "define newtons second law",
                "class_level": "Class 11",
                "subject": "Physics",
                "topic": "Laws of Motion",
                "question_type": "Short Answer",
                "difficulty": "Easy",
                "default_marks": 2.0,
                "source_filename": "paper_a.docx",
            },
            {
                "question_text": "Define Newton's second law?",
                "normalized_text": "define newtons second law",
                "class_level": "Class 11",
                "subject": "Physics",
                "source_filename": "paper_b.docx",
            },
            {
                "question_text": "Explain Ohm's law.",
                "normalized_text": "explain ohms law",
                "class_level": "Class 10",
                "subject": "Physics",
                "topic": "Electricity",
                "question_type": "Short Answer",
                "difficulty": "Easy",
                "default_marks": 3.0,
                "source_filename": "paper_a.docx",
            },
        ],
        actor={"user_id": 1, "username": "admin", "display_name": "Admin"},
    )
    assert first["new_count"] == 2
    assert first["merged_count"] == 1
    assert len(first["results"]) == 3

    # Re-upload existing normalized item in a second batch
    second = temp_db.batch_upsert_questions(
        [
            {
                "question_text": "Define Newton's second law!",
                "normalized_text": "define newtons second law",
                "source_filename": "paper_c.pdf",
            }
        ]
    )
    assert second["new_count"] == 0
    assert second["merged_count"] == 1

    rows = temp_db.get_questions(search="newton")["items"]
    assert len(rows) == 1
    assert rows[0]["frequency"] == 3
    assert rows[0]["sources"] == ["paper_a.docx", "paper_b.docx", "paper_c.pdf"]

    backup = temp_db.export_full_backup()
    assert backup["counts"]["questions"] == 2
    assert len(backup["data"]["questions"]) == 2


def test_create_user_preserves_trimmed_case_and_enforces_case_insensitive_uniqueness(temp_db):
    uid = temp_db.create_user("  Mrs.Sharma  ", "Mrs. Sharma", "hash1", "salt1", role="teacher")
    user = temp_db.get_user_by_id(uid)
    assert user["username"] == "Mrs.Sharma"

    # Strict case-sensitive match finds exact user, wrong case does not
    assert temp_db.get_user_by_username("Mrs.Sharma") is not None
    assert temp_db.get_user_by_username("mrs.sharma") is None

    # Creating colliding casing fails cleanly
    with pytest.raises(ValueError):
        temp_db.create_user("mrs.sharma", "Duplicate", "hash2", "salt2", role="teacher")


def test_session_touch_throttling_skips_recent_writes_and_updates_when_stale(temp_db):
    uid = temp_db.create_user("Teacher1", "Teacher One", "h", "s", role="teacher")
    temp_db.create_session_record("tok_hash_1", uid, ttl_seconds=3600)

    with temp_db.get_connection() as conn:
        cur = temp_db._get_cursor(conn)
        cur.execute("SELECT last_active_at, expires_at FROM user_sessions WHERE token_hash = 'tok_hash_1'")
        initial = cur.fetchone()
        init_last, init_exp = initial[0], initial[1]

    # Within 300s interval: DB timestamps should NOT be rewritten
    rec_recent = temp_db.get_session_record("tok_hash_1", extend_seconds=86400, touch_interval_seconds=300)
    assert rec_recent is not None
    assert rec_recent["username"] == "Teacher1"

    with temp_db.get_connection() as conn:
        cur = temp_db._get_cursor(conn)
        cur.execute("SELECT last_active_at, expires_at FROM user_sessions WHERE token_hash = 'tok_hash_1'")
        after_recent = cur.fetchone()
        assert after_recent[0] == init_last
        assert after_recent[1] == init_exp

    # Force last_active_at 10 minutes into the past: DB write MUST happen
    stale_ts = "2020-01-01 00:00:00"
    with temp_db.get_connection() as conn:
        cur = temp_db._get_cursor(conn)
        cur.execute("UPDATE user_sessions SET last_active_at = ? WHERE token_hash = ?", (stale_ts, "tok_hash_1"))
        conn.commit()

    rec_stale = temp_db.get_session_record("tok_hash_1", extend_seconds=86400, touch_interval_seconds=300)
    assert rec_stale is not None
    with temp_db.get_connection() as conn:
        cur = temp_db._get_cursor(conn)
        cur.execute("SELECT last_active_at FROM user_sessions WHERE token_hash = 'tok_hash_1'")
        refreshed = cur.fetchone()[0]
        assert refreshed != stale_ts


def test_psycopg2_dictrow_row_to_dict_and_exam_header_parity(temp_db):
    class MockCursor:
        def __init__(self, cols):
            self.index = {c: i for i, c in enumerate(cols)}
            self.description = [(c,) for c in cols]

    now_dt = datetime(2026, 11, 29, 12, 0, 0, tzinfo=timezone.utc)
    q_cols = [
        "id", "question_text", "normalized_text", "class_level", "subject",
        "topic", "question_type", "difficulty", "default_marks", "needs_review",
        "review_reason", "frequency", "sources", "created_at", "updated_at",
    ]
    q_dr = psycopg2.extras.DictRow(MockCursor(q_cols))
    for i, val in enumerate([
        7, "Q?", "q", "Class 10", "Physics", "Optics", "MCQ", "Medium",
        1.0, False, "", 2, '["a.docx"]', now_dt, now_dt,
    ]):
        q_dr[i] = val

    converted = temp_db._row_to_dict(q_dr)
    assert converted["id"] == 7
    assert converted["subject"] == "Physics"
    assert converted["topic"] == "Optics"
    assert len(converted) == len(q_cols)

    exam_cols = [
        "id", "exam_code", "title", "subject", "class_level", "institute_name",
        "duration_minutes", "deadline", "total_marks", "instructions", "status",
        "created_by", "created_at", "updated_at",
        "questions_count", "submissions_count", "pending_count",
    ]
    e_dr = psycopg2.extras.DictRow(MockCursor(exam_cols))
    for i, val in enumerate([
        3, "PHY-2026-XYZ", "Midterm", "Physics", "Class 10", "The Squire's Way",
        60, now_dt, 50.0, "Read carefully", "active", 1, now_dt, now_dt, 5, 2, 1,
    ]):
        e_dr[i] = val

    hdr = temp_db._row_to_exam_header(e_dr, include_aggregates=True)
    assert hdr["id"] == 3
    assert hdr["class_level"] == "Class 10"
    assert hdr["institute_name"] == "The Squire's Way"
    assert hdr["questions_count"] == 5
    assert hdr["pending_count"] == 1
