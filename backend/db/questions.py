import json
import re
import time
from typing import List, Dict, Any, Optional, Tuple

from backend.db.base import _iso_ts


class QuestionsMixin:
    """Question Bank CRUD, batch import/restore, duplicate clustering, auto-pick, and metadata cache."""

    _QUESTION_COLS = (
        "id, question_text, class_level, subject, topic, question_type, difficulty, "
        "default_marks, needs_review, review_reason, frequency, sources, "
        "updated_by_name, approved_by_name, approved_at, created_at, updated_at"
    )

    def _row_to_question_dict(self, r, include_normalized: bool = False) -> Dict[str, Any]:
        try:
            srcs = json.loads(r["sources"]) if r["sources"] else []
        except Exception:
            srcs = []
        keys = self._row_keys(r)

        def _get(col, default=None):
            return r[col] if col in keys else default

        def_marks = _get("default_marks")
        needs_rev = _get("needs_review")
        item = {
            "id": r["id"],
            "question_text": r["question_text"],
            "class_level": _get("class_level") or "",
            "subject": _get("subject") or "",
            "topic": _get("topic") or "",
            "question_type": _get("question_type") or "",
            "difficulty": _get("difficulty") or "",
            "default_marks": float(def_marks) if def_marks is not None else None,
            "needs_review": bool(needs_rev) if needs_rev is not None else False,
            "review_reason": _get("review_reason") or "",
            "frequency": r["frequency"] or 1,
            "sources": srcs,
            "updated_by_name": _get("updated_by_name") or "",
            "approved_by_name": _get("approved_by_name") or "",
            "approved_at": _iso_ts(_get("approved_at")),
            "created_at": _iso_ts(r["created_at"]),
            "updated_at": _iso_ts(r["updated_at"]),
        }
        if include_normalized:
            item["normalized_text"] = _get("normalized_text") or ""
        return item

    def find_existing_normalized_map(self, normalized_texts: List[str]) -> Dict[str, Dict[str, Any]]:
        """Batch-looks up existing questions by normalized_text for fast import preview."""
        if not normalized_texts:
            return {}
        unique_norms = list(dict.fromkeys([n for n in normalized_texts if n]))
        if not unique_norms:
            return {}
        found: Dict[str, Dict[str, Any]] = {}
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            chunk_size = 200
            for i in range(0, len(unique_norms), chunk_size):
                chunk = unique_norms[i : i + chunk_size]
                placeholders = ",".join("?" for _ in chunk)
                q = self._format_query(
                    f"SELECT id, normalized_text, question_text, frequency, class_level, subject, topic "
                    f"FROM questions WHERE normalized_text IN ({placeholders})"
                )
                cursor.execute(q, chunk)
                for r in cursor.fetchall():
                    found[r["normalized_text"]] = {
                        "id": r["id"],
                        "question_text": r["question_text"],
                        "frequency": r["frequency"] or 1,
                        "class_level": r["class_level"] or "",
                        "subject": r["subject"] or "",
                        "topic": r["topic"] or "",
                    }
        return found

    def batch_upsert_questions(
        self,
        items: List[Dict[str, Any]],
        actor: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """
        Inserts or merges a batch of questions inside a SINGLE DB transaction,
        avoiding N+1 connection acquires & commits on cloud PostgreSQL.
        Returns summary dict with per-item results and counts.
        """
        if not items:
            return {"new_count": 0, "merged_count": 0, "results": []}

        actor_id, actor_label = self._actor_label(actor)
        norms = [it.get("normalized_text", "") for it in items if it.get("normalized_text")]
        unique_norms = list(dict.fromkeys(norms))

        existing_map: Dict[str, Dict[str, Any]] = {}
        dirty_norms = set()
        results: List[Tuple[int, bool, str]] = []
        new_count = 0
        merged_count = 0

        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)

            # 1. Chunked prefetch of existing matches
            chunk_size = 200
            for i in range(0, len(unique_norms), chunk_size):
                chunk = unique_norms[i : i + chunk_size]
                ph = ",".join("?" for _ in chunk)
                cursor.execute(
                    self._format_query(
                        f"SELECT id, normalized_text, frequency, sources, subject, topic, class_level, "
                        f"question_type, difficulty, default_marks, needs_review, review_reason "
                        f"FROM questions WHERE normalized_text IN ({ph})"
                    ),
                    chunk,
                )
                for r in cursor.fetchall():
                    try:
                        srcs = json.loads(r["sources"]) if r["sources"] else []
                    except Exception:
                        srcs = []
                    existing_map[r["normalized_text"]] = {
                        "id": r["id"],
                        "frequency": int(r["frequency"] or 1),
                        "sources": srcs,
                        "subject": r["subject"] or "",
                        "topic": r["topic"] or "",
                        "class_level": r["class_level"] or "",
                        "question_type": r["question_type"] or "",
                        "difficulty": r["difficulty"] or "",
                        "default_marks": r["default_marks"],
                        "needs_review": bool(r["needs_review"]) if r["needs_review"] is not None else False,
                        "review_reason": r["review_reason"] or "",
                    }

            insert_q = self._format_query("""
                INSERT INTO questions (
                    question_text, normalized_text, class_level, subject, topic,
                    question_type, difficulty, default_marks, needs_review, review_reason,
                    frequency, sources, updated_by, updated_by_name
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
                RETURNING id
            """)

            # 2. Apply inserts immediately (to obtain id + prevent intra-batch duplicate collisions) and stage updates
            for it in items:
                q_text = it.get("question_text") or ""
                norm = it.get("normalized_text") or ""
                if not q_text or not norm:
                    continue

                src = (it.get("source_filename") or "").strip()
                item_sources = it.get("sources") if isinstance(it.get("sources"), list) else ([src] if src else [])

                if norm in existing_map:
                    rec = existing_map[norm]
                    rec["frequency"] += 1
                    for s in item_sources:
                        if s and s not in rec["sources"]:
                            rec["sources"].append(s)
                    if not rec["subject"] and it.get("subject"):
                        rec["subject"] = it["subject"]
                    if not rec["topic"] and it.get("topic"):
                        rec["topic"] = it["topic"]
                    if not rec["class_level"] and it.get("class_level"):
                        rec["class_level"] = it["class_level"]
                    if not rec["question_type"] and it.get("question_type"):
                        rec["question_type"] = it["question_type"]
                    if not rec["difficulty"] and it.get("difficulty"):
                        rec["difficulty"] = it["difficulty"]
                    if rec["default_marks"] is None and it.get("default_marks") is not None:
                        rec["default_marks"] = it["default_marks"]
                    dirty_norms.add(norm)
                    merged_count += 1
                    results.append((rec["id"], True, src))
                else:
                    clean_srcs = [s for s in dict.fromkeys(item_sources) if s]
                    cursor.execute(
                        insert_q,
                        (
                            q_text,
                            norm,
                            (it.get("class_level") or "").strip(),
                            (it.get("subject") or "").strip(),
                            (it.get("topic") or "").strip(),
                            (it.get("question_type") or "").strip(),
                            (it.get("difficulty") or "").strip(),
                            it.get("default_marks"),
                            self._bool_val(bool(it.get("needs_review", False))),
                            (it.get("review_reason") or "").strip(),
                            json.dumps(clean_srcs),
                            actor_id,
                            actor_label,
                        ),
                    )
                    new_id = int(cursor.fetchone()[0])
                    existing_map[norm] = {
                        "id": new_id,
                        "frequency": 1,
                        "sources": clean_srcs,
                        "subject": (it.get("subject") or "").strip(),
                        "topic": (it.get("topic") or "").strip(),
                        "class_level": (it.get("class_level") or "").strip(),
                        "question_type": (it.get("question_type") or "").strip(),
                        "difficulty": (it.get("difficulty") or "").strip(),
                        "default_marks": it.get("default_marks"),
                        "needs_review": bool(it.get("needs_review", False)),
                        "review_reason": (it.get("review_reason") or "").strip(),
                    }
                    new_count += 1
                    results.append((new_id, False, src))

            # 3. Flush accumulated merges in one batch within same transaction
            if dirty_norms:
                extra_actor = ", updated_by = ?, updated_by_name = ?" if actor_label else ""
                upd_q = self._format_query(f"""
                    UPDATE questions
                    SET frequency = ?,
                        sources = ?,
                        subject = ?,
                        topic = ?,
                        class_level = ?,
                        question_type = ?,
                        difficulty = ?,
                        default_marks = ?,
                        needs_review = ?,
                        review_reason = ?,
                        updated_at = CURRENT_TIMESTAMP
                        {extra_actor}
                    WHERE id = ?
                """)
                for norm in dirty_norms:
                    rec = existing_map[norm]
                    params: List[Any] = [
                        rec["frequency"],
                        json.dumps(rec["sources"]),
                        rec["subject"],
                        rec["topic"],
                        rec["class_level"],
                        rec["question_type"],
                        rec["difficulty"],
                        rec["default_marks"],
                        self._bool_val(rec["needs_review"]),
                        rec["review_reason"],
                    ]
                    if actor_label:
                        params.extend([actor_id, actor_label])
                    params.append(rec["id"])
                    cursor.execute(upd_q, params)

            conn.commit()
            self.invalidate_metadata_cache()

        return {
            "new_count": new_count,
            "merged_count": merged_count,
            "results": results,
        }

    def upsert_question(
        self,
        question_text: str,
        normalized_text: str,
        subject: str = "",
        topic: str = "",
        source_filename: str = "",
        class_level: str = "",
        question_type: str = "",
        difficulty: str = "",
        default_marks: Optional[float] = None,
        needs_review: bool = False,
        review_reason: str = "",
        actor: Optional[Dict[str, Any]] = None,
    ) -> Tuple[int, bool]:
        """Inserts a new question or merges if exact normalized match exists."""
        res = self.batch_upsert_questions(
            [
                {
                    "question_text": question_text,
                    "normalized_text": normalized_text,
                    "subject": subject,
                    "topic": topic,
                    "source_filename": source_filename,
                    "class_level": class_level,
                    "question_type": question_type,
                    "difficulty": difficulty,
                    "default_marks": default_marks,
                    "needs_review": needs_review,
                    "review_reason": review_reason,
                }
            ],
            actor=actor,
        )
        qid, is_merged, _ = res["results"][0]
        return qid, is_merged

    def get_questions(
        self,
        search: Optional[str] = None,
        subject: Optional[str] = None,
        topic: Optional[str] = None,
        source: Optional[str] = None,
        class_level: Optional[str] = None,
        question_type: Optional[str] = None,
        difficulty: Optional[str] = None,
        needs_review: Optional[bool] = None,
        sort_by: str = "recent",
        page: int = 1,
        limit: int = 50,
    ) -> Dict[str, Any]:
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            query_parts = ["1=1"]
            params: List[Any] = []

            if search and search.strip():
                like_op = "ILIKE" if self.is_postgres else "LIKE"
                query_parts.append(f"(question_text {like_op} ? OR normalized_text {like_op} ? OR topic {like_op} ?)")
                search_param = f"%{search.strip()}%"
                params.extend([search_param, search_param, search_param])

            for field, val in (
                ("subject", subject),
                ("topic", topic),
                ("class_level", class_level),
                ("question_type", question_type),
                ("difficulty", difficulty),
            ):
                if val and val.strip():
                    query_parts.append(f"LOWER({field}) = LOWER(?)")
                    params.append(val.strip())

            if needs_review is not None:
                if needs_review:
                    query_parts.append("needs_review = ?" if self.is_postgres else "COALESCE(needs_review, 0) = 1")
                    if self.is_postgres:
                        params.append(True)
                else:
                    query_parts.append("COALESCE(needs_review, FALSE) = FALSE" if self.is_postgres else "COALESCE(needs_review, 0) = 0")

            if source and source.strip():
                query_parts.append("sources LIKE ?")
                params.append(f"%{source.strip()}%")

            where_clause = " AND ".join(query_parts)

            sort_map = {
                "recent": "updated_at DESC, id DESC",
                "most_repeated": "frequency DESC, updated_at DESC, id DESC",
                "frequency_desc": "frequency DESC, updated_at DESC, id DESC",
                "least_repeated": "frequency ASC, id ASC",
                "frequency_asc": "frequency ASC, id ASC",
                "marks_desc": "COALESCE(default_marks, -1) DESC, frequency DESC, id DESC",
                "marks_asc": "COALESCE(default_marks, 9999) ASC, frequency DESC, id DESC",
                "oldest": "id ASC",
            }
            order_by = sort_map.get((sort_by or "recent").lower().strip(), "updated_at DESC, id DESC")

            cursor.execute(self._format_query(f"SELECT COUNT(*) FROM questions WHERE {where_clause}"), params)
            total = cursor.fetchone()[0]

            offset = max(0, (page - 1) * limit)
            select_query = self._format_query(f"""
                SELECT {self._QUESTION_COLS}
                FROM questions
                WHERE {where_clause}
                ORDER BY {order_by}
                LIMIT ? OFFSET ?
            """)
            cursor.execute(select_query, params + [limit, offset])

            rows = cursor.fetchall()
            items = [self._row_to_question_dict(r) for r in rows]

            return {
                "total": total,
                "page": page,
                "limit": limit,
                "items": items
            }

    def get_questions_by_ids(self, question_ids: List[int]) -> List[Dict[str, Any]]:
        if not question_ids:
            return []
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            placeholders = ",".join("?" for _ in question_ids)
            query = self._format_query(f"""
                SELECT {self._QUESTION_COLS}
                FROM questions
                WHERE id IN ({placeholders})
            """)
            cursor.execute(query, question_ids)
            rows = cursor.fetchall()
            q_map = {r["id"]: self._row_to_question_dict(r) for r in rows}

            return [q_map[qid] for qid in question_ids if qid in q_map]

    def update_question(
        self,
        question_id: int,
        question_text: Optional[str] = None,
        normalized_text: Optional[str] = None,
        subject: Optional[str] = None,
        topic: Optional[str] = None,
        class_level: Optional[str] = None,
        question_type: Optional[str] = None,
        difficulty: Optional[str] = None,
        default_marks: Optional[float] = None,
        clear_default_marks: bool = False,
        needs_review: Optional[bool] = None,
        review_reason: Optional[str] = None,
        actor: Optional[Dict[str, Any]] = None,
    ) -> bool:
        actor_id, actor_label = self._actor_label(actor)
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)

            if normalized_text is not None:
                dup_q = self._format_query("SELECT id FROM questions WHERE normalized_text = ? AND id != ?")
                cursor.execute(dup_q, (normalized_text, question_id))
                dup_row = cursor.fetchone()
                if dup_row:
                    raise ValueError(
                        f"A question with identical normalized text already exists (#{dup_row['id']}). Use Merge Duplicates to combine them."
                    )

            cursor.execute(self._format_query("SELECT needs_review FROM questions WHERE id = ?"), (question_id,))
            curr_row = cursor.fetchone()
            if not curr_row:
                return False
            was_needs_review = bool(curr_row["needs_review"])

            updates = ["updated_at = CURRENT_TIMESTAMP"]
            params: List[Any] = []

            for field, val in (
                ("question_text", question_text),
                ("normalized_text", normalized_text),
                ("subject", subject),
                ("topic", topic),
                ("class_level", class_level),
                ("question_type", question_type),
                ("difficulty", difficulty),
            ):
                if val is not None:
                    updates.append(f"{field} = ?")
                    params.append(val)

            if clear_default_marks:
                updates.append("default_marks = NULL")
            elif default_marks is not None:
                updates.append("default_marks = ?")
                params.append(float(default_marks))
            if needs_review is not None:
                updates.append("needs_review = ?")
                params.append(self._bool_val(needs_review))
                if not needs_review and review_reason is None:
                    updates.append("review_reason = ?")
                    params.append("")
                if not needs_review and was_needs_review and actor_label:
                    updates.extend(["approved_by = ?", "approved_by_name = ?", "approved_at = CURRENT_TIMESTAMP"])
                    params.extend([actor_id, actor_label])
                elif needs_review:
                    updates.extend(["approved_by = NULL", "approved_by_name = ''", "approved_at = NULL"])
            if review_reason is not None:
                updates.append("review_reason = ?")
                params.append(review_reason)

            if actor_label:
                updates.extend(["updated_by = ?", "updated_by_name = ?"])
                params.extend([actor_id, actor_label])

            params.append(question_id)
            query = self._format_query(f"UPDATE questions SET {', '.join(updates)} WHERE id = ?")
            cursor.execute(query, params)
            conn.commit()
            if cursor.rowcount > 0:
                self.invalidate_metadata_cache()
                return True
            return False

    def bulk_update_questions(
        self,
        question_ids: List[int],
        subject: Optional[str] = None,
        topic: Optional[str] = None,
        class_level: Optional[str] = None,
        question_type: Optional[str] = None,
        difficulty: Optional[str] = None,
        default_marks: Optional[float] = None,
        needs_review: Optional[bool] = None,
        review_reason: Optional[str] = None,
        actor: Optional[Dict[str, Any]] = None,
    ) -> int:
        if not question_ids:
            return 0
        actor_id, actor_label = self._actor_label(actor)
        updates = ["updated_at = CURRENT_TIMESTAMP"]
        params: List[Any] = []

        for field, val in (
            ("subject", subject),
            ("topic", topic),
            ("class_level", class_level),
            ("question_type", question_type),
            ("difficulty", difficulty),
        ):
            if val is not None:
                updates.append(f"{field} = ?")
                params.append(val)

        if default_marks is not None:
            updates.append("default_marks = ?")
            params.append(float(default_marks))
        if needs_review is not None:
            updates.append("needs_review = ?")
            params.append(self._bool_val(needs_review))
            if not needs_review and review_reason is None:
                updates.append("review_reason = ?")
                params.append("")
            if not needs_review and actor_label:
                updates.extend(["approved_by = ?", "approved_by_name = ?", "approved_at = CURRENT_TIMESTAMP"])
                params.extend([actor_id, actor_label])
            elif needs_review:
                updates.extend(["approved_by = NULL", "approved_by_name = ''", "approved_at = NULL"])
        if review_reason is not None:
            updates.append("review_reason = ?")
            params.append(review_reason)

        if len(updates) == 1:
            return 0

        if actor_label:
            updates.extend(["updated_by = ?", "updated_by_name = ?"])
            params.extend([actor_id, actor_label])

        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            placeholders = ",".join("?" for _ in question_ids)
            query = self._format_query(f"UPDATE questions SET {', '.join(updates)} WHERE id IN ({placeholders})")
            cursor.execute(query, params + question_ids)
            conn.commit()
            count = cursor.rowcount
            if count > 0:
                self.invalidate_metadata_cache()
            return count

    def merge_questions(
        self,
        target_id: int,
        source_ids: List[int],
        merged_text: Optional[str] = None,
        merged_normalized_text: Optional[str] = None,
        actor: Optional[Dict[str, Any]] = None,
    ) -> Optional[Dict[str, Any]]:
        """
        Merges one or more duplicate question records (`source_ids`) into `target_id`.
        Sums frequencies, unions source filenames, preserves best metadata, repoints exam_questions,
        and deletes `source_ids`.
        """
        clean_sources = [sid for sid in dict.fromkeys(source_ids) if sid != target_id]
        if not clean_sources:
            raise ValueError("At least one distinct duplicate question ID must be provided to merge.")

        all_ids = [target_id] + clean_sources
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            placeholders = ",".join("?" for _ in all_ids)
            cursor.execute(
                self._format_query(
                    f"SELECT id, question_text, normalized_text, class_level, subject, topic, question_type, "
                    f"difficulty, default_marks, needs_review, review_reason, frequency, sources "
                    f"FROM questions WHERE id IN ({placeholders})"
                ),
                all_ids,
            )
            rows = cursor.fetchall()
            row_map = {r["id"]: r for r in rows}
            if target_id not in row_map:
                return None

            target = row_map[target_id]
            total_freq = int(target["frequency"] or 1)
            try:
                merged_src_list = json.loads(target["sources"]) if target["sources"] else []
            except Exception:
                merged_src_list = []

            class_level = target["class_level"] or ""
            subject = target["subject"] or ""
            topic = target["topic"] or ""
            q_type = target["question_type"] or ""
            diff = target["difficulty"] or ""
            def_marks = target["default_marks"]

            actual_losers = []
            for sid in clean_sources:
                src_row = row_map.get(sid)
                if not src_row:
                    continue
                actual_losers.append(sid)
                total_freq += int(src_row["frequency"] or 1)
                try:
                    s_srcs = json.loads(src_row["sources"]) if src_row["sources"] else []
                except Exception:
                    s_srcs = []
                for s in s_srcs:
                    if s and s not in merged_src_list:
                        merged_src_list.append(s)

                if not class_level and src_row["class_level"]:
                    class_level = src_row["class_level"]
                if not subject and src_row["subject"]:
                    subject = src_row["subject"]
                if not topic and src_row["topic"]:
                    topic = src_row["topic"]
                if not q_type and src_row["question_type"]:
                    q_type = src_row["question_type"]
                if not diff and src_row["difficulty"]:
                    diff = src_row["difficulty"]
                if def_marks is None and src_row["default_marks"] is not None:
                    def_marks = src_row["default_marks"]

            if not actual_losers:
                raise ValueError("None of the specified source duplicate IDs were found.")

            loser_ph = ",".join("?" for _ in actual_losers)
            cursor.execute(
                self._format_query(f"UPDATE exam_questions SET question_id = ? WHERE question_id IN ({loser_ph})"),
                [target_id] + actual_losers,
            )
            cursor.execute(
                self._format_query(f"DELETE FROM questions WHERE id IN ({loser_ph})"),
                actual_losers,
            )

            final_text = merged_text if merged_text is not None else target["question_text"]
            final_norm = merged_normalized_text if merged_normalized_text is not None else target["normalized_text"]

            cursor.execute(
                self._format_query("SELECT id FROM questions WHERE normalized_text = ? AND id != ?"),
                (final_norm, target_id),
            )
            other_dup = cursor.fetchone()
            if other_dup:
                raise ValueError(f"Merged text matches another existing question (#{other_dup['id']}). Include #{other_dup['id']} in the merge.")

            actor_id, actor_label = self._actor_label(actor)
            upd_q = self._format_query("""
                UPDATE questions
                SET question_text = ?,
                    normalized_text = ?,
                    class_level = ?,
                    subject = ?,
                    topic = ?,
                    question_type = ?,
                    difficulty = ?,
                    default_marks = ?,
                    needs_review = ?,
                    review_reason = ?,
                    frequency = ?,
                    sources = ?,
                    updated_by = COALESCE(?, updated_by),
                    updated_by_name = CASE WHEN ? != '' THEN ? ELSE updated_by_name END,
                    approved_by = COALESCE(?, approved_by),
                    approved_by_name = CASE WHEN ? != '' THEN ? ELSE approved_by_name END,
                    approved_at = CURRENT_TIMESTAMP,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            """)
            cursor.execute(
                upd_q,
                (
                    final_text,
                    final_norm,
                    class_level,
                    subject,
                    topic,
                    q_type,
                    diff,
                    def_marks,
                    self._bool_val(False),
                    "",
                    total_freq,
                    json.dumps(merged_src_list),
                    actor_id,
                    actor_label,
                    actor_label,
                    actor_id,
                    actor_label,
                    actor_label,
                    target_id,
                ),
            )
            conn.commit()
            self.invalidate_metadata_cache()

        res = self.get_questions_by_ids([target_id])
        return res[0] if res else None

    def find_potential_duplicates(self, threshold: float = 0.80, limit_groups: int = 40) -> List[Dict[str, Any]]:
        """
        Scans the library for near-duplicate question groups using an inverted token bucket
        index so comparisons stay near-linear even on large banks, while enforcing cross-chapter separation.
        """
        from backend.services.dedup import compute_text_similarity

        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(f"""
                SELECT id, question_text, normalized_text, class_level, subject, topic, question_type,
                       difficulty, default_marks, needs_review, review_reason, frequency, sources, created_at, updated_at
                FROM questions
                ORDER BY frequency DESC, id ASC
            """)
            rows = cursor.fetchall()

        records = [self._row_to_question_dict(r, include_normalized=True) for r in rows]
        n = len(records)
        if n < 2:
            return []

        tokens_list = [set(re.findall(r"[a-z0-9]{3,}", rec["normalized_text"])) for rec in records]
        token_buckets: Dict[str, List[int]] = {}
        for idx, toks in enumerate(tokens_list):
            if len(records[idx]["normalized_text"]) < 12:
                continue
            for tok in toks:
                token_buckets.setdefault(tok, []).append(idx)

        visited = set()
        groups: List[Dict[str, Any]] = []

        for i in range(n):
            ri = records[i]
            if ri["id"] in visited or len(ri["normalized_text"]) < 12:
                continue
            ti = tokens_list[i]
            if not ti:
                continue

            # Gather candidate indices sharing meaningful tokens (avoid O(N^2) full scan)
            cand_counts: Dict[int, int] = {}
            for tok in ti:
                bucket = token_buckets.get(tok, [])
                if len(bucket) > 400:
                    continue
                for j in bucket:
                    if j > i:
                        cand_counts[j] = cand_counts.get(j, 0) + 1

            min_shared = 2 if len(ti) >= 4 else 1
            candidate_indices = sorted(j for j, cnt in cand_counts.items() if cnt >= min_shared)

            cluster = [ri]
            best_sim = 0.0
            cls_i = (ri.get("class_level") or "").strip().lower()
            len_a = len(ri["normalized_text"])

            for j in candidate_indices:
                rj = records[j]
                if rj["id"] in visited:
                    continue
                cls_j = (rj.get("class_level") or "").strip().lower()
                if cls_i and cls_j and cls_i != cls_j:
                    continue
                len_b = len(rj["normalized_text"])
                if min(len_a, len_b) / max(len_a, len_b, 1) < 0.65:
                    continue
                tj = tokens_list[j]
                if tj:
                    overlap = len(ti & tj) / max(len(ti | tj), 1)
                    if overlap < 0.45:
                        continue

                sim = compute_text_similarity(ri["normalized_text"], rj["normalized_text"])
                eff_threshold = threshold
                topic_j = (rj.get("topic") or "").strip().lower()
                subj_j = (rj.get("subject") or "").strip().lower()
                cluster_topics = {(c.get("topic") or "").strip().lower() for c in cluster if (c.get("topic") or "").strip()}
                cluster_subjects = {(c.get("subject") or "").strip().lower() for c in cluster if (c.get("subject") or "").strip()}
                if topic_j and any(t != topic_j for t in cluster_topics):
                    eff_threshold = max(eff_threshold, 0.95)
                if subj_j and any(s != subj_j for s in cluster_subjects):
                    eff_threshold = max(eff_threshold, 0.95)
                if sim >= eff_threshold:
                    cluster.append(rj)
                    best_sim = max(best_sim, sim)

            if len(cluster) > 1:
                for item in cluster:
                    visited.add(item["id"])
                groups.append({
                    "similarity": round(best_sim * 100, 1),
                    "suggested_target_id": cluster[0]["id"],
                    "questions": cluster,
                })
                if len(groups) >= limit_groups:
                    break

        return groups

    def auto_pick_questions(
        self,
        class_level: Optional[str] = None,
        subject: Optional[str] = None,
        topics: Optional[List[str]] = None,
        question_type: Optional[str] = None,
        difficulty: Optional[str] = None,
        count: Optional[int] = None,
        target_marks: Optional[float] = None,
        prefer_most_repeated: bool = True,
        spread_topics: bool = True,
        exclude_needs_review: bool = True,
        exclude_ids: Optional[List[int]] = None,
    ) -> Dict[str, Any]:
        """1-Click Auto-Pick Paper Builder with round-robin chapter diversity."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            query_parts = ["1=1"]
            params: List[Any] = []

            for field, val in (
                ("class_level", class_level),
                ("subject", subject),
                ("question_type", question_type),
                ("difficulty", difficulty),
            ):
                if val and val.strip():
                    query_parts.append(f"LOWER({field}) = LOWER(?)")
                    params.append(val.strip())

            if topics:
                clean_topics = [t.strip().lower() for t in topics if t and t.strip()]
                if clean_topics:
                    t_ph = ",".join("?" for _ in clean_topics)
                    query_parts.append(f"LOWER(topic) IN ({t_ph})")
                    params.extend(clean_topics)
            if exclude_needs_review:
                query_parts.append("COALESCE(needs_review, FALSE) = FALSE" if self.is_postgres else "COALESCE(needs_review, 0) = 0")
            if exclude_ids:
                ex_ph = ",".join("?" for _ in exclude_ids)
                query_parts.append(f"id NOT IN ({ex_ph})")
                params.extend(exclude_ids)

            where_clause = " AND ".join(query_parts)
            order_sql = "frequency DESC, updated_at DESC, id ASC" if prefer_most_repeated else "updated_at DESC, id DESC"
            query = self._format_query(f"""
                SELECT {self._QUESTION_COLS}
                FROM questions
                WHERE {where_clause}
                ORDER BY {order_sql}
            """)
            cursor.execute(query, params)
            candidates = [self._row_to_question_dict(r) for r in cursor.fetchall()]

        if not candidates:
            return {"questions": [], "total_picked": 0, "total_marks": 0.0, "available_matching": 0}

        if spread_topics:
            buckets: Dict[str, List[Dict[str, Any]]] = {}
            for c in candidates:
                key = (c.get("topic") or "General").lower()
                buckets.setdefault(key, []).append(c)
            ordered_candidates: List[Dict[str, Any]] = []
            bucket_lists = list(buckets.values())
            max_len = max(len(b) for b in bucket_lists)
            for idx in range(max_len):
                for b in bucket_lists:
                    if idx < len(b):
                        ordered_candidates.append(b[idx])
        else:
            ordered_candidates = candidates

        picked: List[Dict[str, Any]] = []
        running_marks = 0.0
        max_count = count if (count and count > 0) else None
        max_marks = float(target_marks) if (target_marks and target_marks > 0) else None
        if max_count is None and max_marks is None:
            max_count = 10

        for cand in ordered_candidates:
            q_marks = float(cand["default_marks"]) if cand.get("default_marks") is not None else 2.0
            if max_marks is not None and running_marks + q_marks > max_marks:
                continue
            picked.append(cand)
            running_marks += q_marks
            if max_count is not None and len(picked) >= max_count:
                break
            if max_marks is not None and running_marks >= max_marks:
                break

        return {
            "questions": picked,
            "total_picked": len(picked),
            "total_marks": round(running_marks, 2),
            "available_matching": len(candidates),
        }

    def delete_question(self, question_id: int) -> bool:
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(self._format_query("DELETE FROM questions WHERE id = ?"), (question_id,))
            conn.commit()
            if cursor.rowcount > 0:
                self.invalidate_metadata_cache()
                return True
            return False

    def delete_questions(self, question_ids: List[int]) -> int:
        if not question_ids:
            return 0
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            placeholders = ",".join("?" for _ in question_ids)
            cursor.execute(self._format_query(f"DELETE FROM questions WHERE id IN ({placeholders})"), question_ids)
            conn.commit()
            count = cursor.rowcount
            if count > 0:
                self.invalidate_metadata_cache()
            return count

    def restore_deleted_question(
        self,
        snapshot: Dict[str, Any],
        actor: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Restores a deleted question from an audit snapshot, preserving frequency, sources & tags."""
        from backend.services.dedup import clean_question_text, normalize_question_text

        q_text = clean_question_text(snapshot.get("question_text") or "")
        if not q_text:
            raise ValueError("Deleted snapshot has empty question_text.")
        norm_text = (snapshot.get("normalized_text") or "").strip() or normalize_question_text(q_text)
        actor_id, actor_label = self._actor_label(actor)
        srcs = snapshot.get("sources") if isinstance(snapshot.get("sources"), list) else []
        freq = max(1, int(snapshot.get("frequency") or 1))
        def_marks = snapshot.get("default_marks")
        def_marks = float(def_marks) if def_marks is not None else None
        needs_rev = bool(snapshot.get("needs_review", False))
        rev_reason = (snapshot.get("review_reason") or "").strip()

        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(self._format_query("SELECT id FROM questions WHERE normalized_text = ?"), (norm_text,))
            existing = cursor.fetchone()
            if existing:
                qid = existing["id"]
                merged = True
            else:
                insert_q = self._format_query("""
                    INSERT INTO questions (
                        question_text, normalized_text, class_level, subject, topic,
                        question_type, difficulty, default_marks, needs_review, review_reason,
                        frequency, sources, updated_by, updated_by_name
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    RETURNING id
                """)
                cursor.execute(
                    insert_q,
                    (
                        q_text,
                        norm_text,
                        (snapshot.get("class_level") or "").strip(),
                        (snapshot.get("subject") or "").strip(),
                        (snapshot.get("topic") or "").strip(),
                        (snapshot.get("question_type") or "").strip(),
                        (snapshot.get("difficulty") or "").strip(),
                        def_marks,
                        self._bool_val(needs_rev),
                        rev_reason,
                        freq,
                        json.dumps(srcs),
                        actor_id,
                        actor_label,
                    ),
                )
                qid = cursor.fetchone()[0]
                conn.commit()
                self.invalidate_metadata_cache()
                merged = False

        restored_list = self.get_questions_by_ids([qid])
        return {"question": restored_list[0] if restored_list else None, "already_existed": merged}

    def get_metadata(self, force_refresh: bool = False) -> Dict[str, Any]:
        """Returns distinct classes, subjects, topics, types, difficulties, and sources with stats (cached 5m)."""
        now = time.time()
        if not force_refresh and self._metadata_cache is not None and (now - self._metadata_cache_time < self._metadata_ttl):
            return dict(self._metadata_cache)

        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            nr_cond = "CASE WHEN needs_review THEN 1 ELSE 0 END" if self.is_postgres else "COALESCE(needs_review, 0)"
            cursor.execute(
                f"SELECT COUNT(*), COALESCE(SUM(frequency), 0), COALESCE(SUM({nr_cond}), 0) FROM questions"
            )
            row = cursor.fetchone()
            unique_count = int(row[0] or 0)
            total_occurrences = int(row[1] or 0)
            needs_review_count = int(row[2] or 0)
            merged_count = max(0, total_occurrences - unique_count)

            # Fetch distinct facets + sources in one lightweight scan over indexed/text columns
            cursor.execute(
                "SELECT class_level, subject, topic, question_type, difficulty, sources FROM questions"
            )
            class_set, subj_set, topic_set, type_set, diff_set, all_sources = set(), set(), set(), set(), set(), set()
            for r in cursor.fetchall():
                if r[0]:
                    class_set.add(r[0])
                if r[1]:
                    subj_set.add(r[1])
                if r[2]:
                    topic_set.add(r[2])
                if r[3]:
                    type_set.add(r[3])
                if r[4]:
                    diff_set.add(r[4])
                if r[5]:
                    try:
                        for s in json.loads(r[5]):
                            if s:
                                all_sources.add(s)
                    except Exception:
                        pass

            res = {
                "total_unique": unique_count,
                "total_occurrences": total_occurrences,
                "merged_duplicates": merged_count,
                "needs_review_count": needs_review_count,
                "class_levels": sorted(class_set),
                "subjects": sorted(subj_set),
                "topics": sorted(topic_set),
                "question_types": sorted(type_set),
                "difficulties": sorted(diff_set),
                "sources": sorted(all_sources),
                "is_postgres": self.is_postgres
            }
            self._metadata_cache = res
            self._metadata_cache_time = time.time()
            return res

    def get_all_questions_for_backup(self) -> List[Dict[str, Any]]:
        """Exports all questions in full detail for JSON backup and portability."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(f"SELECT {self._QUESTION_COLS}, normalized_text FROM questions ORDER BY id ASC")
            rows = cursor.fetchall()
            return [self._row_to_question_dict(r, include_normalized=True) for r in rows]

    def restore_questions_from_backup(self, questions_data: List[Dict[str, Any]]) -> Dict[str, int]:
        """Restores a list of question records from backup using a single batched transaction."""
        from backend.services.dedup import clean_question_text, normalize_question_text

        batch_items: List[Dict[str, Any]] = []
        skipped = 0
        for q in questions_data:
            cleaned = clean_question_text(q.get("question_text", ""))
            if not cleaned:
                skipped += 1
                continue
            norm_text = q.get("normalized_text") or normalize_question_text(cleaned)
            if not norm_text:
                skipped += 1
                continue
            sources = q.get("sources", [])
            batch_items.append({
                "question_text": cleaned,
                "normalized_text": norm_text,
                "subject": (q.get("subject") or "").strip(),
                "topic": (q.get("topic") or "").strip(),
                "class_level": (q.get("class_level") or "").strip(),
                "question_type": (q.get("question_type") or "").strip(),
                "difficulty": (q.get("difficulty") or "").strip(),
                "default_marks": q.get("default_marks"),
                "needs_review": bool(q.get("needs_review", False)),
                "review_reason": (q.get("review_reason") or "").strip(),
                "sources": [s for s in sources if s] if isinstance(sources, list) and sources else ["Backup Import"],
            })

        res = self.batch_upsert_questions(batch_items)
        return {
            "restored": res["new_count"],
            "merged": res["merged_count"],
            "skipped": skipped,
            "total": len(questions_data),
        }
