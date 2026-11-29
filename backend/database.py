"""
Backward-compatible Database facade composing modular repository mixins from `backend.db`.
"""
from backend.db import (
    BaseDatabase,
    QuestionsMixin,
    UsersMixin,
    ExamsMixin,
    AuditMixin,
    PSYCOPG2_AVAILABLE,
    _iso_ts,
    _parse_utc_dt,
)


class Database(QuestionsMixin, UsersMixin, ExamsMixin, AuditMixin, BaseDatabase):
    """Unified thread-safe SQLite/PostgreSQL persistence facade."""


__all__ = ["Database", "PSYCOPG2_AVAILABLE", "_iso_ts", "_parse_utc_dt"]
