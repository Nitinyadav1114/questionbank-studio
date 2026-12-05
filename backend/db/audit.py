import json
from typing import List, Dict, Any, Optional

from backend.db.base import _iso_ts


class AuditMixin:
    """Comprehensive audit log persistence, querying, and restoration tracking."""

    def insert_audit_log(
        self,
        category: str,
        action: str,
        summary: str,
        actor: Optional[Dict[str, Any]] = None,
        entity_type: str = "",
        entity_id: Optional[int] = None,
        diff: Optional[Dict[str, Any]] = None,
        snapshot: Optional[Dict[str, Any]] = None,
        ip_address: str = "",
    ) -> int:
        actor_uid = None
        actor_username = ""
        actor_display = ""
        actor_role = ""
        if isinstance(actor, dict):
            raw_uid = actor.get("user_id") or actor.get("id")
            try:
                actor_uid = int(raw_uid) if raw_uid is not None else None
            except (TypeError, ValueError):
                actor_uid = None
            actor_username = (actor.get("username") or "").strip()[:100]
            actor_display = (actor.get("display_name") or actor_username).strip()[:150]
            actor_role = (actor.get("role") or "").strip()[:20]

        diff_str = json.dumps(diff, ensure_ascii=False) if diff else ""
        snap_str = json.dumps(snapshot, ensure_ascii=False) if snapshot else ""

        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            valid_uid = None
            if actor_uid is not None:
                cursor.execute(self._format_query("SELECT id FROM users WHERE id = ?"), (actor_uid,))
                if cursor.fetchone():
                    valid_uid = actor_uid

            q = self._format_query("""
                INSERT INTO audit_logs (
                    actor_user_id, actor_username, actor_display_name, actor_role,
                    category, action, entity_type, entity_id,
                    summary, diff_json, snapshot_json, ip_address
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                RETURNING id
            """)
            cursor.execute(
                q,
                (
                    valid_uid,
                    actor_username,
                    actor_display,
                    actor_role,
                    category.strip()[:50],
                    action.strip()[:80],
                    (entity_type or "").strip()[:50],
                    entity_id,
                    (summary or "").strip(),
                    diff_str,
                    snap_str,
                    (ip_address or "").strip()[:64],
                ),
            )
            log_id = cursor.fetchone()[0]
            conn.commit()
            return int(log_id)

    def _row_to_audit_dict(self, r, include_snapshot: bool = False) -> Dict[str, Any]:
        diff_parsed = None
        if r["diff_json"]:
            try:
                diff_parsed = json.loads(r["diff_json"])
            except Exception:
                diff_parsed = None
        has_snap = bool(r["snapshot_json"])
        restored_flag = bool(isinstance(diff_parsed, dict) and diff_parsed.get("restored"))
        item = {
            "id": r["id"],
            "actor_user_id": r["actor_user_id"],
            "actor_username": r["actor_username"] or "",
            "actor_display_name": r["actor_display_name"] or "",
            "actor_role": r["actor_role"] or "",
            "category": r["category"],
            "action": r["action"],
            "entity_type": r["entity_type"] or "",
            "entity_id": r["entity_id"],
            "summary": r["summary"] or "",
            "diff": diff_parsed,
            "has_snapshot": has_snap,
            "restored": restored_flag,
            "ip_address": r["ip_address"] or "",
            "created_at": _iso_ts(r["created_at"]),
        }
        if include_snapshot and r["snapshot_json"]:
            try:
                item["snapshot"] = json.loads(r["snapshot_json"])
            except Exception:
                item["snapshot"] = None
        return item

    def query_audit_logs(
        self,
        category: Optional[str] = None,
        actor_user_id: Optional[int] = None,
        action: Optional[str] = None,
        search: Optional[str] = None,
        page: int = 1,
        page_size: int = 50,
    ) -> Dict[str, Any]:
        parts = ["1=1"]
        params: List[Any] = []
        if category and category.strip():
            parts.append("LOWER(category) = LOWER(?)")
            params.append(category.strip())
        if actor_user_id is not None:
            parts.append("actor_user_id = ?")
            params.append(int(actor_user_id))
        if action and action.strip():
            parts.append("LOWER(action) = LOWER(?)")
            params.append(action.strip())
        if search and search.strip():
            like_op = "ILIKE" if self.is_postgres else "LIKE"
            parts.append(f"(summary {like_op} ? OR actor_username {like_op} ? OR actor_display_name {like_op} ? OR action {like_op} ?)")
            sp = f"%{search.strip()}%"
            params.extend([sp, sp, sp, sp])

        where_sql = " AND ".join(parts)
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(self._format_query(f"SELECT COUNT(*) FROM audit_logs WHERE {where_sql}"), params)
            total = int(cursor.fetchone()[0])

            offset = max(0, (page - 1) * page_size)
            cursor.execute(
                self._format_query(f"""
                    SELECT id, actor_user_id, actor_username, actor_display_name, actor_role,
                           category, action, entity_type, entity_id, summary, diff_json,
                           snapshot_json, ip_address, created_at
                    FROM audit_logs
                    WHERE {where_sql}
                    ORDER BY id DESC
                    LIMIT ? OFFSET ?
                """),
                params + [page_size, offset],
            )
            rows = cursor.fetchall()
            return {
                "total": total,
                "page": page,
                "page_size": page_size,
                "items": [self._row_to_audit_dict(r, include_snapshot=False) for r in rows],
            }

    def get_audit_log_by_id(self, log_id: int) -> Optional[Dict[str, Any]]:
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(
                self._format_query("""
                    SELECT id, actor_user_id, actor_username, actor_display_name, actor_role,
                           category, action, entity_type, entity_id, summary, diff_json,
                           snapshot_json, ip_address, created_at
                    FROM audit_logs
                    WHERE id = ?
                """),
                (log_id,),
            )
            row = cursor.fetchone()
            return self._row_to_audit_dict(row, include_snapshot=True) if row else None

    def mark_audit_log_restored(self, log_id: int, restored_question_id: int) -> None:
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(self._format_query("SELECT diff_json FROM audit_logs WHERE id = ?"), (log_id,))
            row = cursor.fetchone()
            if not row:
                return
            try:
                diff_obj = json.loads(row["diff_json"]) if row["diff_json"] else {}
            except Exception:
                diff_obj = {}
            if not isinstance(diff_obj, dict):
                diff_obj = {}
            diff_obj["restored"] = True
            diff_obj["restored_question_id"] = restored_question_id
            cursor.execute(
                self._format_query("UPDATE audit_logs SET diff_json = ? WHERE id = ?"),
                (json.dumps(diff_obj, ensure_ascii=False), log_id),
            )
            conn.commit()
