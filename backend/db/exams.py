import re
import time
import secrets
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional, Tuple

from backend.db.base import _iso_ts, PSYCOPG2_AVAILABLE

try:
    import psycopg2
except ImportError:
    psycopg2 = None
import sqlite3


class ExamsMixin:
    """Digital exams, submissions, grading studio, marksheet, and full backup exports."""

    def _row_to_exam_header(self, r, include_aggregates: bool = False) -> Dict[str, Any]:
        keys = self._row_keys(r)
        exam = {
            "id": r["id"],
            "exam_code": r["exam_code"],
            "title": r["title"],
            "subject": r["subject"] or "",
            "class_level": (r["class_level"] if "class_level" in keys else "") or "",
            "institute_name": (r["institute_name"] if "institute_name" in keys else "") or "The Squire's Way",
            "duration_minutes": r["duration_minutes"],
            "deadline": _iso_ts(r["deadline"]),
            "total_marks": float(r["total_marks"]),
            "instructions": r["instructions"] or "",
            "status": r["status"],
            "created_by": r["created_by"],
            "created_at": _iso_ts(r["created_at"]),
            "updated_at": _iso_ts(r["updated_at"]),
        }
        if include_aggregates:
            exam["questions_count"] = int(r["questions_count"] or 0)
            exam["submissions_count"] = int(r["submissions_count"] or 0)
            exam["pending_count"] = int(r["pending_count"] or 0)
        return exam

    def _fetch_exam_questions(self, cursor, exam_id: int) -> List[Dict[str, Any]]:
        cursor.execute(
            self._format_query("""
                SELECT id, question_id, question_order, question_text, marks, section_title
                FROM exam_questions
                WHERE exam_id = ?
                ORDER BY question_order ASC
            """),
            (exam_id,),
        )
        res = []
        for qr in cursor.fetchall():
            qkeys = self._row_keys(qr)
            res.append({
                "id": qr["id"],
                "question_id": qr["question_id"],
                "question_order": qr["question_order"],
                "question_text": qr["question_text"],
                "marks": float(qr["marks"]),
                "section_title": (qr["section_title"] if "section_title" in qkeys else "") or "",
            })
        return res

    def generate_exam_slug(self, subject: str = "") -> str:
        """Generates a short unique exam slug, e.g. ENG-2026-X9A."""
        clean_subj = re.sub(r'[^A-Za-z]', '', subject or "").upper()[:4] or "EXAM"
        if len(clean_subj) < 3:
            clean_subj = (clean_subj + "EXAM")[:3]
        year = datetime.now(timezone.utc).year
        charset = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            for _ in range(100):
                suffix = "".join(secrets.choice(charset) for _ in range(3))
                candidate = f"{clean_subj}-{year}-{suffix}"
                cursor.execute(self._format_query("SELECT id FROM exams WHERE exam_code = ?"), (candidate,))
                if not cursor.fetchone():
                    return candidate
        return f"{clean_subj}-{year}-{int(time.time()) % 10000}"

    def create_exam(
        self,
        title: str,
        subject: str = "",
        duration_minutes: int = 60,
        deadline: str = "",
        instructions: str = "",
        total_marks: Optional[float] = None,
        questions: Optional[List[Dict[str, Any]]] = None,
        created_by: Optional[int] = None,
        exam_code: Optional[str] = None,
        class_level: str = "",
        institute_name: str = "The Squire's Way"
    ) -> Dict[str, Any]:
        """Creates an exam with snapshot questions inside a single transaction."""
        code = exam_code or self.generate_exam_slug(subject)
        q_list = questions or []
        if total_marks is None or total_marks <= 0:
            computed_total_marks = sum(float(q.get("marks", 1.0)) for q in q_list) if q_list else 0.0
        else:
            computed_total_marks = float(total_marks)

        clean_class = (class_level or "").strip()
        clean_inst = (institute_name or "The Squire's Way").strip()

        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)

            actual_created_by = None
            if created_by is not None:
                cursor.execute(self._format_query("SELECT id FROM users WHERE id = ?"), (created_by,))
                if cursor.fetchone():
                    actual_created_by = created_by

            cursor.execute(
                self._format_query("""
                    INSERT INTO exams (
                        exam_code, title, subject, class_level, institute_name,
                        duration_minutes, deadline, total_marks, instructions, status, created_by
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
                    RETURNING id
                """),
                (code, title.strip(), subject.strip(), clean_class, clean_inst, duration_minutes, deadline, computed_total_marks, instructions, actual_created_by),
            )
            exam_id = cursor.fetchone()[0]

            q_insert = self._format_query("""
                INSERT INTO exam_questions (exam_id, question_id, question_order, question_text, marks, section_title)
                VALUES (?, ?, ?, ?, ?, ?)
            """)
            for idx, q in enumerate(q_list):
                cursor.execute(
                    q_insert,
                    (
                        exam_id,
                        q.get("question_id"),
                        q.get("question_order") or (idx + 1),
                        q.get("question_text") or "",
                        float(q.get("marks", 1.0)),
                        (q.get("section_title") or "").strip(),
                    ),
                )

            conn.commit()

        return self.get_exam_by_id(exam_id)

    def get_exams(
        self,
        status: Optional[str] = None,
        limit: int = 50,
        page: int = 1
    ) -> Dict[str, Any]:
        """Lists exams with correlated count subqueries (avoids Q × S join multiplication)."""
        offset = max(0, (page - 1) * limit)
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            base_where = ""
            params: List[Any] = []
            if status:
                base_where = "WHERE e.status = ?"
                params.append(status)

            cursor.execute(self._format_query(f"SELECT COUNT(*) FROM exams e {base_where}"), tuple(params))
            row = cursor.fetchone()
            total_count = row[0] if row else 0

            query = f"""
                SELECT e.id, e.exam_code, e.title, e.subject, e.class_level, e.institute_name,
                       e.duration_minutes, e.deadline, e.total_marks, e.instructions,
                       e.status, e.created_by, e.created_at, e.updated_at,
                       (SELECT COUNT(*) FROM exam_questions eq WHERE eq.exam_id = e.id) AS questions_count,
                       (SELECT COUNT(*) FROM exam_submissions es WHERE es.exam_id = e.id) AS submissions_count,
                       (SELECT COUNT(*) FROM exam_submissions es WHERE es.exam_id = e.id AND es.status = 'submitted') AS pending_count
                FROM exams e
                {base_where}
                ORDER BY e.created_at DESC
                LIMIT ? OFFSET ?
            """
            cursor.execute(self._format_query(query), tuple(list(params) + [limit, offset]))
            rows = cursor.fetchall()
            exams_list = [self._row_to_exam_header(r, include_aggregates=True) for r in rows]

            return {
                "exams": exams_list,
                "total": total_count,
                "page": page,
                "limit": limit
            }

    def get_exam_by_code(self, exam_code: str, include_questions: bool = True) -> Optional[Dict[str, Any]]:
        """Retrieves an exam by unique slug code, optionally including questions."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(
                self._format_query("""
                    SELECT id, exam_code, title, subject, class_level, institute_name, duration_minutes, deadline,
                           total_marks, instructions, status, created_by, created_at, updated_at
                    FROM exams
                    WHERE exam_code = ?
                """),
                (exam_code.strip(),),
            )
            row = cursor.fetchone()
            if not row:
                return None

            exam = self._row_to_exam_header(row)
            exam["questions"] = []
            if include_questions:
                exam["questions"] = self._fetch_exam_questions(cursor, row["id"])
                exam["questions_count"] = len(exam["questions"])
            return exam

    def get_exam_by_id(self, exam_id: int, include_questions: bool = True) -> Optional[Dict[str, Any]]:
        """Retrieves an exam by primary key ID."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(
                self._format_query("""
                    SELECT id, exam_code, title, subject, class_level, institute_name, duration_minutes, deadline,
                           total_marks, instructions, status, created_by, created_at, updated_at
                    FROM exams
                    WHERE id = ?
                """),
                (exam_id,),
            )
            row = cursor.fetchone()
            if not row:
                return None

            exam = self._row_to_exam_header(row)
            exam["questions"] = []
            if include_questions:
                exam["questions"] = self._fetch_exam_questions(cursor, row["id"])
                exam["questions_count"] = len(exam["questions"])
            return exam

    def extend_exam_deadline(
        self,
        exam_id: int,
        new_deadline: str,
        reopen_if_closed: bool = False,
        duration_minutes: Optional[int] = None
    ) -> Optional[Dict[str, Any]]:
        """Updates an exam's deadline (and optionally re-opens it or adjusts duration)."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(self._format_query("SELECT id, status FROM exams WHERE id = ?"), (exam_id,))
            row = cursor.fetchone()
            if not row:
                return None

            updates = ["deadline = ?", "updated_at = CURRENT_TIMESTAMP"]
            params: List[Any] = [new_deadline]

            if reopen_if_closed and row["status"] != "active":
                updates.append("status = 'active'")
            if duration_minutes is not None:
                updates.append("duration_minutes = ?")
                params.append(int(duration_minutes))

            params.append(exam_id)
            cursor.execute(self._format_query(f"UPDATE exams SET {', '.join(updates)} WHERE id = ?"), params)
            conn.commit()
        return self.get_exam_by_id(exam_id, include_questions=False)

    def toggle_exam_status(self, exam_id: int) -> Optional[str]:
        """Toggles an exam's status between 'active' and 'closed'."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(self._format_query("SELECT status FROM exams WHERE id = ?"), (exam_id,))
            row = cursor.fetchone()
            if not row:
                return None
            new_status = "closed" if row["status"] == "active" else "active"
            cursor.execute(
                self._format_query("UPDATE exams SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?"),
                (new_status, exam_id),
            )
            conn.commit()
            return new_status

    def delete_exam(self, exam_id: int) -> bool:
        """Deletes an exam and cascades deletion to questions and submissions."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(self._format_query("DELETE FROM exams WHERE id = ?"), (exam_id,))
            conn.commit()
            return cursor.rowcount > 0

    def create_submission(
        self,
        exam_id: int,
        student_name: str,
        roll_number: str,
        section: str = "",
        time_taken_seconds: int = 0,
        answers: Optional[List[Dict[str, Any]]] = None,
        is_emergency: bool = False,
        emergency_hash: Optional[str] = None
    ) -> Dict[str, Any]:
        """Records student submission answers with duplicate detection and emergency audit flags."""
        integrity_errors = (sqlite3.IntegrityError, psycopg2.IntegrityError) if PSYCOPG2_AVAILABLE else (sqlite3.IntegrityError,)

        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            clean_name = student_name.strip()
            clean_roll = roll_number.strip().upper()
            clean_section = section.strip() if section else ""

            cursor.execute(
                self._format_query("SELECT id FROM exam_submissions WHERE exam_id = ? AND UPPER(roll_number) = ?"),
                (exam_id, clean_roll),
            )
            if cursor.fetchone():
                raise ValueError(f"A submission for Roll Number '{clean_roll}' already exists for this exam.")

            try:
                if self.is_postgres:
                    sub_q = """
                        INSERT INTO exam_submissions (exam_id, student_name, roll_number, section, time_taken_seconds, status, is_emergency, emergency_hash)
                        VALUES (%s, %s, %s, %s, %s, 'submitted', %s, %s)
                        RETURNING id, submitted_at
                    """
                    cursor.execute(sub_q, (exam_id, clean_name, clean_roll, clean_section, time_taken_seconds, is_emergency, emergency_hash))
                    row = cursor.fetchone()
                    submission_id = row[0]
                    submitted_at = _iso_ts(row[1])
                else:
                    sub_q = """
                        INSERT INTO exam_submissions (exam_id, student_name, roll_number, section, time_taken_seconds, status, is_emergency, emergency_hash)
                        VALUES (?, ?, ?, ?, ?, 'submitted', ?, ?)
                    """
                    cursor.execute(sub_q, (exam_id, clean_name, clean_roll, clean_section, time_taken_seconds, int(is_emergency), emergency_hash))
                    submission_id = cursor.lastrowid
                    submitted_at = datetime.now(timezone.utc).isoformat()
            except integrity_errors:
                try:
                    conn.rollback()
                except Exception:
                    pass
                raise ValueError(f"A submission for Roll Number '{clean_roll}' already exists for this exam.")

            if answers:
                ans_q = self._format_query(
                    "INSERT INTO exam_submission_answers (submission_id, question_id, typed_answer, image_data) VALUES (?, ?, ?, ?)"
                )
                for ans in answers:
                    cursor.execute(
                        ans_q,
                        (submission_id, ans.get("question_id"), ans.get("typed_answer") or "", ans.get("image_data") or ""),
                    )

            conn.commit()

        return {
            "submission_id": submission_id,
            "exam_id": exam_id,
            "student_name": clean_name,
            "roll_number": clean_roll,
            "section": clean_section,
            "submitted_at": submitted_at,
            "time_taken_seconds": time_taken_seconds,
            "status": "submitted",
            "is_emergency": bool(is_emergency),
            "emergency_hash": emergency_hash
        }

    def get_exam_stats(self, exam: Dict[str, Any], submissions: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Computes class summary stats for an exam's submissions."""
        total_subs = len(submissions)
        graded = [s for s in submissions if s.get("status") == "graded" and s.get("total_score") is not None]
        pending_count = sum(1 for s in submissions if s.get("status") != "graded")
        total_marks = float(exam.get("total_marks") or 0.0)

        if not graded:
            return {
                "total_submissions": total_subs,
                "graded_count": 0,
                "pending_count": pending_count,
                "average_score": None,
                "average_percentage": None,
                "highest_score": None,
                "lowest_score": None,
                "pass_count": 0,
                "pass_rate": None,
            }

        scores = [float(s["total_score"]) for s in graded]
        avg_score = round(sum(scores) / len(scores), 2)
        highest = max(scores)
        lowest = min(scores)
        avg_pct = round((avg_score / total_marks) * 100, 1) if total_marks > 0 else None
        pass_count = sum(1 for sc in scores if (total_marks <= 0 or (sc / total_marks) >= 0.40))
        pass_rate = round((pass_count / len(scores)) * 100, 1)

        return {
            "total_submissions": total_subs,
            "graded_count": len(graded),
            "pending_count": pending_count,
            "average_score": avg_score,
            "average_percentage": avg_pct,
            "highest_score": highest,
            "lowest_score": lowest,
            "pass_count": pass_count,
            "pass_rate": pass_rate,
        }

    def get_submission_by_exam_and_roll(self, exam_id: int, roll_number: str) -> Optional[Dict[str, Any]]:
        """Retrieves a submission by exam ID and student roll number."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            clean_roll = roll_number.strip().upper()
            cursor.execute(
                self._format_query("""
                    SELECT s.id, s.exam_id, s.student_name, s.roll_number, s.section,
                           s.submitted_at, s.time_taken_seconds, s.status, s.total_score,
                           s.feedback, s.graded_at, s.is_emergency, s.emergency_hash,
                           e.title AS exam_title, e.exam_code, e.total_marks
                    FROM exam_submissions s
                    JOIN exams e ON e.id = s.exam_id
                    WHERE s.exam_id = ? AND UPPER(s.roll_number) = ?
                """),
                (exam_id, clean_roll),
            )
            row = cursor.fetchone()
            if not row:
                return None

            row_keys = self._row_keys(row)
            sub_dict = {
                "id": row["id"],
                "exam_id": row["exam_id"],
                "exam_title": row["exam_title"],
                "exam_code": row["exam_code"],
                "total_marks": float(row["total_marks"]),
                "student_name": row["student_name"],
                "roll_number": row["roll_number"],
                "section": row["section"] or "",
                "submitted_at": _iso_ts(row["submitted_at"]),
                "time_taken_seconds": row["time_taken_seconds"],
                "status": row["status"],
                "is_emergency": bool(row["is_emergency"]) if "is_emergency" in row_keys else False,
                "emergency_hash": row["emergency_hash"] if "emergency_hash" in row_keys else None,
                "total_score": float(row["total_score"]) if row["total_score"] is not None else None,
                "percentage": round((float(row["total_score"]) / float(row["total_marks"])) * 100, 1) if (row["total_score"] is not None and row["total_marks"] > 0) else None,
                "feedback": row["feedback"] or "",
                "graded_at": _iso_ts(row["graded_at"]) if row["graded_at"] else None,
                "questions": []
            }

            cursor.execute(
                self._format_query("""
                    SELECT esa.id, esa.question_id, esa.typed_answer, esa.image_data,
                           esa.marks_awarded, esa.feedback,
                           eq.question_order, eq.question_text, eq.marks AS max_marks, eq.section_title
                    FROM exam_submission_answers esa
                    JOIN exam_questions eq ON eq.id = esa.question_id
                    WHERE esa.submission_id = ?
                    ORDER BY eq.question_order ASC
                """),
                (row["id"],),
            )
            ans_rows = cursor.fetchall()
            sub_dict["questions"] = [
                {
                    "question_id": ar["question_id"],
                    "question_order": ar["question_order"],
                    "question_text": ar["question_text"],
                    "marks": float(ar["max_marks"]),
                    "section_title": (ar["section_title"] if "section_title" in self._row_keys(ar) else "") or "",
                    "marks_awarded": float(ar["marks_awarded"]) if ar["marks_awarded"] is not None else None,
                    "typed_answer": ar["typed_answer"] or "",
                    "image_data": ar["image_data"] or "",
                    "feedback": ar["feedback"] or ""
                }
                for ar in ans_rows
            ]
            return sub_dict

    def get_submissions_for_exam(self, exam_id: int) -> List[Dict[str, Any]]:
        """Lists all submissions for a specific exam for teacher evaluation."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(
                self._format_query("""
                    SELECT s.id, s.exam_id, s.student_name, s.roll_number, s.section,
                           s.submitted_at, s.time_taken_seconds, s.status, s.total_score,
                           s.feedback, s.graded_at, s.is_emergency, s.emergency_hash, e.total_marks
                    FROM exam_submissions s
                    JOIN exams e ON e.id = s.exam_id
                    WHERE s.exam_id = ?
                    ORDER BY s.submitted_at DESC
                """),
                (exam_id,),
            )
            rows = cursor.fetchall()
            res_list = []
            for r in rows:
                r_keys = self._row_keys(r)
                res_list.append({
                    "id": r["id"],
                    "exam_id": r["exam_id"],
                    "student_name": r["student_name"],
                    "roll_number": r["roll_number"],
                    "section": r["section"] or "",
                    "submitted_at": _iso_ts(r["submitted_at"]),
                    "time_taken_seconds": r["time_taken_seconds"],
                    "status": r["status"],
                    "is_emergency": bool(r["is_emergency"]) if "is_emergency" in r_keys else False,
                    "emergency_hash": r["emergency_hash"] if "emergency_hash" in r_keys else None,
                    "total_score": float(r["total_score"]) if r["total_score"] is not None else None,
                    "total_marks": float(r["total_marks"]),
                    "feedback": r["feedback"] or "",
                    "graded_at": _iso_ts(r["graded_at"]) if r["graded_at"] else None
                })
            return res_list

    def get_exam_marksheet_scores(self, exam_id: int) -> Tuple[List[Dict[str, Any]], Dict[Tuple[int, int], Optional[float]]]:
        """Returns ordered exam questions and {(submission_id, exam_question_id): marks_awarded} for CSV marksheet."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(
                self._format_query(
                    "SELECT id, question_order, marks FROM exam_questions WHERE exam_id = ? ORDER BY question_order ASC"
                ),
                (exam_id,),
            )
            q_rows = [
                {"id": r["id"], "question_order": r["question_order"], "marks": float(r["marks"])}
                for r in cursor.fetchall()
            ]
            cursor.execute(
                self._format_query("""
                    SELECT esa.submission_id, esa.question_id, esa.marks_awarded
                    FROM exam_submission_answers esa
                    JOIN exam_submissions s ON s.id = esa.submission_id
                    WHERE s.exam_id = ?
                """),
                (exam_id,),
            )
            score_map: Dict[Tuple[int, int], Optional[float]] = {}
            for r in cursor.fetchall():
                score_map[(r["submission_id"], r["question_id"])] = (
                    float(r["marks_awarded"]) if r["marks_awarded"] is not None else None
                )
            return q_rows, score_map

    def get_submission_detail(self, submission_id: int) -> Optional[Dict[str, Any]]:
        """Retrieves full submission details with answers for grading studio."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            cursor.execute(
                self._format_query("""
                    SELECT s.id, s.exam_id, s.student_name, s.roll_number, s.section,
                           s.submitted_at, s.time_taken_seconds, s.status, s.total_score,
                           s.feedback, s.graded_at, s.graded_by, s.is_emergency, s.emergency_hash,
                           e.title AS exam_title, e.exam_code, e.subject AS exam_subject, e.total_marks
                    FROM exam_submissions s
                    JOIN exams e ON e.id = s.exam_id
                    WHERE s.id = ?
                """),
                (submission_id,),
            )
            row = cursor.fetchone()
            if not row:
                return None

            row_keys = self._row_keys(row)
            sub_dict = {
                "id": row["id"],
                "exam_id": row["exam_id"],
                "exam_title": row["exam_title"],
                "exam_code": row["exam_code"],
                "exam_subject": row["exam_subject"] or "",
                "total_marks": float(row["total_marks"]),
                "student_name": row["student_name"],
                "roll_number": row["roll_number"],
                "section": row["section"] or "",
                "submitted_at": _iso_ts(row["submitted_at"]),
                "time_taken_seconds": row["time_taken_seconds"],
                "status": row["status"],
                "is_emergency": bool(row["is_emergency"]) if "is_emergency" in row_keys else False,
                "emergency_hash": row["emergency_hash"] if "emergency_hash" in row_keys else None,
                "total_score": float(row["total_score"]) if row["total_score"] is not None else None,
                "percentage": round((float(row["total_score"]) / float(row["total_marks"])) * 100, 1) if (row["total_score"] is not None and row["total_marks"] > 0) else None,
                "feedback": row["feedback"] or "",
                "graded_by": row["graded_by"],
                "graded_at": _iso_ts(row["graded_at"]) if row["graded_at"] else None,
                "answers": []
            }

            cursor.execute(
                self._format_query("""
                    SELECT esa.id, esa.question_id, esa.typed_answer, esa.image_data,
                           esa.marks_awarded, esa.feedback,
                           eq.question_order, eq.question_text, eq.marks AS max_marks, eq.section_title
                    FROM exam_submission_answers esa
                    JOIN exam_questions eq ON eq.id = esa.question_id
                    WHERE esa.submission_id = ?
                    ORDER BY eq.question_order ASC
                """),
                (submission_id,),
            )
            ans_rows = cursor.fetchall()
            sub_dict["answers"] = [
                {
                    "id": ar["id"],
                    "question_id": ar["question_id"],
                    "question_order": ar["question_order"],
                    "question_text": ar["question_text"],
                    "max_marks": float(ar["max_marks"]),
                    "section_title": (ar["section_title"] if "section_title" in self._row_keys(ar) else "") or "",
                    "marks_awarded": float(ar["marks_awarded"]) if ar["marks_awarded"] is not None else None,
                    "typed_answer": ar["typed_answer"] or "",
                    "image_data": ar["image_data"] or "",
                    "feedback": ar["feedback"] or ""
                }
                for ar in ans_rows
            ]
            return sub_dict

    def grade_submission(
        self,
        submission_id: int,
        grades: List[Dict[str, Any]],
        overall_feedback: str = "",
        graded_by: Optional[int] = None
    ) -> Optional[Dict[str, Any]]:
        """Publishes teacher grading and feedback for a submission."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)
            total_awarded = 0.0

            update_ans_q = self._format_query("""
                UPDATE exam_submission_answers
                SET marks_awarded = ?, feedback = ?
                WHERE submission_id = ? AND question_id = ?
            """)
            for g in grades:
                q_id = g.get("question_id")
                marks = float(g.get("marks_awarded", 0.0))
                fb = g.get("feedback") or ""
                total_awarded += marks
                cursor.execute(update_ans_q, (marks, fb, submission_id, q_id))

            actual_graded_by = None
            if graded_by is not None:
                cursor.execute(self._format_query("SELECT id FROM users WHERE id = ?"), (graded_by,))
                if cursor.fetchone():
                    actual_graded_by = graded_by

            cursor.execute(
                self._format_query("""
                    UPDATE exam_submissions
                    SET total_score = ?, feedback = ?, status = 'graded', graded_by = ?, graded_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                """),
                (total_awarded, overall_feedback, actual_graded_by, submission_id),
            )
            conn.commit()

        return self.get_submission_detail(submission_id)

    def export_full_backup(self) -> Dict[str, Any]:
        """Exports a complete JSON disaster recovery backup of questions, exams, and submissions."""
        with self.get_connection() as conn:
            cursor = self._get_cursor(conn)

            cursor.execute("SELECT id, question_text, normalized_text, class_level, subject, topic, question_type, difficulty, default_marks, needs_review, review_reason, frequency, sources, created_at, updated_at FROM questions ORDER BY id ASC")
            questions = [self._row_to_dict(r) for r in cursor.fetchall()]

            cursor.execute("SELECT id, username, display_name, role, is_active, created_at FROM users ORDER BY id ASC")
            users = [self._row_to_dict(r) for r in cursor.fetchall()]

            cursor.execute("SELECT id, exam_code, title, subject, class_level, institute_name, duration_minutes, deadline, total_marks, instructions, status, created_by, created_at FROM exams ORDER BY id ASC")
            exams = [self._row_to_dict(r) for r in cursor.fetchall()]

            cursor.execute("SELECT id, exam_id, question_id, question_order, question_text, marks, section_title, created_at FROM exam_questions ORDER BY exam_id ASC, question_order ASC")
            exam_questions = [self._row_to_dict(r) for r in cursor.fetchall()]

            cursor.execute("SELECT id, exam_id, student_name, roll_number, section, submitted_at, time_taken_seconds, status, total_score, feedback, graded_by, graded_at, created_at, is_emergency, emergency_hash FROM exam_submissions ORDER BY id ASC")
            submissions = [self._row_to_dict(r) for r in cursor.fetchall()]

            cursor.execute("SELECT id, submission_id, question_id, typed_answer, image_data, marks_awarded, feedback, created_at FROM exam_submission_answers ORDER BY submission_id ASC, id ASC")
            answers = [self._row_to_dict(r) for r in cursor.fetchall()]

            def sanitize_record(d):
                clean = {}
                for k, v in d.items():
                    if isinstance(v, datetime):
                        clean[k] = v.isoformat()
                    elif v is not None and not isinstance(v, (str, int, float, bool, list, dict)):
                        clean[k] = str(v)
                    else:
                        clean[k] = v
                return clean

            return {
                "backup_version": "3.5.0",
                "exported_at": datetime.now(timezone.utc).isoformat(),
                "counts": {
                    "questions": len(questions),
                    "users": len(users),
                    "exams": len(exams),
                    "exam_questions": len(exam_questions),
                    "submissions": len(submissions),
                    "answers": len(answers)
                },
                "data": {
                    "questions": [sanitize_record(q) for q in questions],
                    "users": [sanitize_record(u) for u in users],
                    "exams": [sanitize_record(e) for e in exams],
                    "exam_questions": [sanitize_record(eq) for eq in exam_questions],
                    "submissions": [sanitize_record(s) for s in submissions],
                    "answers": [sanitize_record(a) for a in answers]
                }
            }
