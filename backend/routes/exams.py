import io
import re
import csv
import json
import asyncio
import hashlib
import secrets
from datetime import datetime, timezone, timedelta
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import Response
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.graphics import renderSVG

from backend.core.deps import (
    SUBMISSION_SEMAPHORE,
    csv_safe_cell,
    get_db,
    record_audit,
    require_admin,
    verify_auth,
)
from backend.models import (
    EmergencySubmissionPayload,
    ExamCreateRequest,
    ExamDeadlineUpdateRequest,
    GradeSubmissionRequest,
    StudentSubmissionRequest,
)

router = APIRouter(tags=["exams"])


def generate_qr_svg(url: str, size: int = 200) -> str:
    """Generates pure vector SVG QR code using installed reportlab."""
    qr_widget = QrCodeWidget(url)
    bounds = qr_widget.getBounds()
    width = bounds[2] - bounds[0]
    height = bounds[3] - bounds[1]
    drawing = Drawing(size, size, transform=[size / width, 0, 0, size / height, 0, 0])
    drawing.add(qr_widget)
    return renderSVG.drawToString(drawing)


def parse_iso_datetime(dt_str: str) -> datetime:
    """Parses ISO-like datetime string, handling trailing Z or missing tz."""
    clean_str = dt_str.strip()
    if clean_str.endswith("Z"):
        clean_str = clean_str[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(clean_str)
    except Exception:
        for fmt in ("%Y-%m-%dT%H:%M", "%Y-%m-%d %H:%M", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
            try:
                dt = datetime.strptime(clean_str, fmt)
                break
            except Exception:
                pass
        else:
            raise ValueError(f"Invalid datetime format: {dt_str}")
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


@router.post("/api/exams")
def create_exam(
    payload: ExamCreateRequest,
    request: Request,
    current_user: dict = Depends(verify_auth),
):
    """Creates a new digital exam with snapshot questions."""
    db = get_db()
    try:
        parse_iso_datetime(payload.deadline)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid deadline format: {e}")

    questions_data = [
        {
            "question_id": q.question_id,
            "question_text": q.question_text,
            "marks": q.marks,
            "question_order": q.question_order or (idx + 1),
            "section_title": q.section_title or "",
        }
        for idx, q in enumerate(payload.questions)
    ]

    created_by_id = current_user.get("user_id") if isinstance(current_user, dict) else None
    exam = db.create_exam(
        title=payload.title,
        subject=payload.subject or "",
        duration_minutes=payload.duration_minutes,
        deadline=payload.deadline,
        instructions=payload.instructions or "",
        total_marks=payload.total_marks,
        questions=questions_data,
        created_by=created_by_id,
        class_level=payload.class_level or "",
        institute_name=payload.institute_name or "The Squire's Way",
    )

    base_url = str(request.base_url).rstrip('/')
    exam_url = f"{base_url}/exam/{exam['exam_code']}"
    exam["exam_url"] = exam_url
    exam["qr_svg"] = generate_qr_svg(exam_url, size=200)
    record_audit(
        request,
        current_user,
        "exam",
        "exam.create",
        f"Created exam '{exam['title']}' ({exam['exam_code']}, {exam.get('questions_count', len(questions_data))} Qs)",
        entity_type="exam",
        entity_id=exam["id"],
        diff={"exam_code": exam["exam_code"], "total_marks": exam["total_marks"], "deadline": exam["deadline"]},
    )
    return exam


@router.get("/api/exams")
def list_exams(
    status: Optional[str] = Query(None, description="Filter by status ('active' or 'closed')"),
    limit: int = Query(50, ge=1, le=100),
    page: int = Query(1, ge=1),
    current_user: dict = Depends(verify_auth),
):
    """Lists exams with questions count, submissions count, and pending grading count."""
    return get_db().get_exams(status=status, limit=limit, page=page)


@router.get("/api/exams/{id}/detail")
def get_exam_detail_for_clone(id: int, current_user: dict = Depends(verify_auth)):
    """Returns full exam details and ordered questions for cloning back into Paper Cart."""
    exam = get_db().get_exam_by_id(id, include_questions=True)
    if not exam:
        raise HTTPException(status_code=404, detail="Exam not found.")
    return exam


@router.get("/api/exams/{code}")
def get_public_exam(code: str):
    """Public metadata endpoint for student exam room with server clock synchronization."""
    exam = get_db().get_exam_by_code(code, include_questions=True)
    if not exam:
        raise HTTPException(status_code=404, detail="Exam not found.")

    return {
        "id": exam["id"],
        "exam_code": exam["exam_code"],
        "title": exam["title"],
        "subject": exam["subject"],
        "class_level": exam.get("class_level", ""),
        "institute_name": exam.get("institute_name", "The Squire's Way"),
        "duration_minutes": exam["duration_minutes"],
        "deadline": exam["deadline"],
        "total_marks": exam["total_marks"],
        "instructions": exam["instructions"],
        "status": exam["status"],
        "questions_count": exam["questions_count"],
        "server_now_utc": datetime.now(timezone.utc).isoformat(),
        "questions": [
            {
                "id": q["id"],
                "question_order": q["question_order"],
                "question_text": q["question_text"],
                "marks": q["marks"],
                "section_title": q.get("section_title", ""),
            }
            for q in exam["questions"]
        ],
    }


@router.post("/api/exams/{code}/submit")
async def submit_exam_answers(code: str, payload: StudentSubmissionRequest):
    """Public student submission endpoint with concurrency throttle, deadline and duplicate enforcement."""
    db = get_db()
    async with SUBMISSION_SEMAPHORE:
        exam = await asyncio.to_thread(db.get_exam_by_code, code, include_questions=False)
        if not exam:
            raise HTTPException(status_code=404, detail="Exam not found.")

        if exam["status"] != "active":
            raise HTTPException(status_code=400, detail="Submission rejected: Exam is not currently active.")

        try:
            deadline_dt = parse_iso_datetime(exam["deadline"])
            now_utc = datetime.now(timezone.utc)
            grace_period = timedelta(seconds=300)
            if now_utc > (deadline_dt + grace_period):
                raise HTTPException(status_code=400, detail="Submission rejected: Exam deadline has passed.")
        except HTTPException:
            raise
        except Exception:
            pass

        try:
            student_name = payload.get_student_name()
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))

        answers_data = [
            {
                "question_id": a.question_id,
                "typed_answer": a.typed_answer or "",
                "image_data": a.image_data or "",
            }
            for a in payload.answers
        ]

        try:
            sub = await asyncio.to_thread(
                db.create_submission,
                exam_id=exam["id"],
                student_name=student_name,
                roll_number=payload.roll_number,
                section=payload.section or "",
                time_taken_seconds=payload.time_taken_seconds,
                answers=answers_data,
            )
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))

        return {
            "submission_id": sub["submission_id"],
            "exam_code": code,
            "student_name": student_name,
            "roll_number": sub["roll_number"],
            "submitted_at": sub["submitted_at"],
            "time_taken_seconds": sub["time_taken_seconds"],
            "status": "submitted",
            "message": "Submission recorded successfully.",
        }


@router.post("/api/exams/{code}/import-emergency")
async def import_emergency_submission(
    code: str,
    payload: EmergencySubmissionPayload,
    current_user: dict = Depends(verify_auth),
):
    """Teacher/Admin imports an emergency offline submission package (.squire) with integrity signature verification."""
    db = get_db()
    async with SUBMISSION_SEMAPHORE:
        exam = await asyncio.to_thread(db.get_exam_by_code, code, include_questions=False)
        if not exam:
            raise HTTPException(status_code=404, detail="Exam not found.")

        if payload.exam_code.strip().upper() != code.strip().upper():
            raise HTTPException(status_code=400, detail="Exam code mismatch in emergency package.")

        clean_roll = payload.roll_number.strip().upper()
        clean_name = payload.student_name.strip()
        expected_raw = f"{payload.exam_code.strip().upper()}:{clean_roll}:{payload.client_timestamp}:{len(payload.answers)}"
        computed_hash = hashlib.sha256(expected_raw.encode("utf-8")).hexdigest()

        valid_hash = False
        if secrets.compare_digest(payload.integrity_hash.lower(), computed_hash.lower()):
            valid_hash = True
        else:
            answers_json = json.dumps(
                [{"q": a.question_id, "t": a.typed_answer or "", "i": bool(a.image_data)} for a in payload.answers],
                sort_keys=True,
            )
            alt_hash = hashlib.sha256(f"{expected_raw}:{answers_json}".encode("utf-8")).hexdigest()
            if secrets.compare_digest(payload.integrity_hash.lower(), alt_hash.lower()):
                valid_hash = True
            elif payload.integrity_hash.lower().startswith("sha256fallback_"):
                poly_hash = 0
                for char in expected_raw:
                    poly_hash = (((poly_hash << 5) - poly_hash) + ord(char)) & 0xFFFFFFFF
                    if poly_hash >= 0x80000000:
                        poly_hash -= 0x100000000
                expected_fallback = f"sha256fallback_{hex(abs(poly_hash))[2:]}"
                if secrets.compare_digest(payload.integrity_hash.lower(), expected_fallback.lower()):
                    valid_hash = True

        if not valid_hash:
            raise HTTPException(
                status_code=400,
                detail="Integrity check failed: Emergency file checksum mismatch. This package may have been modified or corrupted.",
            )

        answers_data = [
            {
                "question_id": a.question_id,
                "typed_answer": a.typed_answer or "",
                "image_data": a.image_data or "",
            }
            for a in payload.answers
        ]

        try:
            sub = await asyncio.to_thread(
                db.create_submission,
                exam_id=exam["id"],
                student_name=clean_name,
                roll_number=clean_roll,
                section=payload.section or "",
                time_taken_seconds=payload.time_taken_seconds,
                answers=answers_data,
                is_emergency=True,
                emergency_hash=payload.integrity_hash,
            )
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))

        return {
            "submission_id": sub["submission_id"],
            "exam_code": code,
            "student_name": clean_name,
            "roll_number": sub["roll_number"],
            "submitted_at": sub["submitted_at"],
            "time_taken_seconds": sub["time_taken_seconds"],
            "status": "submitted",
            "is_emergency": True,
            "message": "Emergency offline submission successfully verified and imported into grading studio.",
        }


@router.get("/api/exams/{code}/result")
def get_student_result(code: str, roll_number: str = Query(..., description="Student roll number or ID")):
    """Public student result lookup by roll number."""
    db = get_db()
    exam = db.get_exam_by_code(code, include_questions=False)
    if not exam:
        raise HTTPException(status_code=404, detail="Exam not found.")

    sub = db.get_submission_by_exam_and_roll(exam["id"], roll_number)
    if not sub:
        raise HTTPException(status_code=404, detail=f"No submission found for roll number '{roll_number}' in this exam.")

    if sub.get("status") != "graded":
        return {
            "status": "pending_evaluation",
            "submission_id": sub["id"],
            "student_name": sub["student_name"],
            "roll_number": sub["roll_number"],
            "section": sub.get("section", ""),
            "submitted_at": sub["submitted_at"],
            "time_taken_seconds": sub.get("time_taken_seconds", 0),
            "message": "Your submission has been recorded and is currently awaiting instructor evaluation.",
        }

    return {
        "status": "published",
        "submission_id": sub["id"],
        "student_name": sub["student_name"],
        "roll_number": sub["roll_number"],
        "section": sub.get("section", ""),
        "submitted_at": sub["submitted_at"],
        "time_taken_seconds": sub.get("time_taken_seconds", 0),
        "total_score": sub["total_score"],
        "total_marks": sub["total_marks"],
        "percentage": sub["percentage"],
        "feedback": sub.get("feedback", ""),
        "graded_at": sub.get("graded_at"),
        "questions": sub.get("questions", []),
    }


@router.get("/api/exams/{id}/submissions")
def list_exam_submissions(id: int, current_user: dict = Depends(verify_auth)):
    """Teacher lists all student submissions for an exam along with class summary stats."""
    db = get_db()
    exam = db.get_exam_by_id(id, include_questions=False)
    if not exam:
        raise HTTPException(status_code=404, detail="Exam not found.")

    submissions = db.get_submissions_for_exam(id)
    stats = db.get_exam_stats(exam, submissions)
    return {"exam": exam, "submissions": submissions, "stats": stats, "total": len(submissions)}


@router.get("/api/exams/{id}/marksheet.csv")
def export_exam_marksheet_csv(id: int, current_user: dict = Depends(verify_auth)):
    """Exports exam submissions & graded marks as a downloadable CSV Marksheet (Teacher & Admin)."""
    db = get_db()
    exam = db.get_exam_by_id(id, include_questions=False)
    if not exam:
        raise HTTPException(status_code=404, detail="Exam not found.")

    submissions = db.get_submissions_for_exam(id)
    submissions_sorted = sorted(submissions, key=lambda s: (s.get("section") or "", s.get("roll_number") or ""))
    exam_qs, score_map = db.get_exam_marksheet_scores(id)

    output = io.StringIO()
    writer = csv.writer(output)
    q_headers = [
        f"Q{q.get('question_order') or (i + 1)} (/{q['marks']:g})"
        for i, q in enumerate(exam_qs)
    ]
    writer.writerow([
        "Exam Code", "Exam Title", "Roll Number", "Student Name", "Section",
        "Status", "Score Awarded", "Max Marks", "Percentage (%)", "Time Taken (min)",
        "Submitted At", "Graded At", "Emergency Import", *q_headers, "Overall Feedback",
    ])

    total_marks = float(exam.get("total_marks") or 0.0)
    for sub in submissions_sorted:
        score = sub.get("total_score")
        pct = round((float(score) / total_marks) * 100, 1) if (score is not None and total_marks > 0) else ""
        mins = round(int(sub.get("time_taken_seconds") or 0) / 60.0, 1)
        q_scores = [
            (score_map[(sub["id"], q["id"])] if score_map.get((sub["id"], q["id"])) is not None else "")
            for q in exam_qs
        ]
        writer.writerow([
            csv_safe_cell(exam["exam_code"]),
            csv_safe_cell(exam["title"]),
            csv_safe_cell(sub.get("roll_number", "")),
            csv_safe_cell(sub.get("student_name", "")),
            csv_safe_cell(sub.get("section", "")),
            csv_safe_cell(sub.get("status", "")),
            score if score is not None else "",
            total_marks,
            pct,
            mins,
            csv_safe_cell(sub.get("submitted_at", "")),
            csv_safe_cell(sub.get("graded_at") or ""),
            "Yes" if sub.get("is_emergency") else "No",
            *q_scores,
            csv_safe_cell(sub.get("feedback", "")),
        ])

    csv_bytes = output.getvalue().encode("utf-8-sig")
    safe_code = re.sub(r"[^a-zA-Z0-9_-]", "_", exam["exam_code"])
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{safe_code}_marksheet.csv"'},
    )


@router.get("/api/submissions/{sub_id}")
def get_submission_detail(sub_id: int, current_user: dict = Depends(verify_auth)):
    """Teacher views detailed submission answer sheets for grading."""
    sub = get_db().get_submission_detail(sub_id)
    if not sub:
        raise HTTPException(status_code=404, detail="Submission not found.")
    return sub


@router.post("/api/submissions/{sub_id}/grade")
def grade_submission(
    request: Request,
    sub_id: int,
    payload: GradeSubmissionRequest,
    current_user: dict = Depends(verify_auth),
):
    """Teacher publishes grades, question feedback, and overall evaluation."""
    db = get_db()
    sub = db.get_submission_detail(sub_id)
    if not sub:
        raise HTTPException(status_code=404, detail="Submission not found.")

    grades_data = [
        {"question_id": g.get_question_id(), "marks_awarded": g.get_marks(), "feedback": g.get_feedback()}
        for g in payload.get_grades_list()
    ]

    graded_by_id = current_user.get("user_id") if isinstance(current_user, dict) else None
    updated = db.grade_submission(
        submission_id=sub_id,
        grades=grades_data,
        overall_feedback=payload.overall_feedback or "",
        graded_by=graded_by_id,
    )

    record_audit(
        request,
        current_user,
        "exam",
        "submission.grade",
        f"Graded submission #{sub_id} for {sub.get('student_name', '')} ({sub.get('roll_number', '')}) -> {updated.get('total_score')}/{updated.get('total_marks')}",
        entity_type="submission",
        entity_id=sub_id,
        diff={"before": {"status": sub.get("status"), "total_score": sub.get("total_score")}, "after": {"status": "graded", "total_score": updated.get("total_score")}},
    )

    return {"message": "Grade and evaluation published successfully.", "submission": updated}


@router.patch("/api/exams/{id}/deadline")
def extend_exam_deadline(
    request: Request,
    id: int,
    payload: ExamDeadlineUpdateRequest,
    current_user: dict = Depends(verify_auth),
):
    """Extends/updates an existing exam's deadline and optionally re-opens it (Teacher & Admin)."""
    db = get_db()
    try:
        parse_iso_datetime(payload.deadline)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid deadline format: {e}")

    before_exam = db.get_exam_by_id(id, include_questions=False)
    updated = db.extend_exam_deadline(
        exam_id=id,
        new_deadline=payload.deadline,
        reopen_if_closed=payload.reopen_if_closed,
        duration_minutes=payload.duration_minutes,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Exam not found.")

    record_audit(
        request,
        current_user,
        "exam",
        "exam.extend_deadline",
        f"Updated deadline for '{updated['title']}' ({updated['exam_code']})",
        entity_type="exam",
        entity_id=id,
        diff={
            "before": {"deadline": (before_exam or {}).get("deadline"), "status": (before_exam or {}).get("status")},
            "after": {"deadline": updated.get("deadline"), "status": updated.get("status")},
        },
    )

    return {"message": "Exam deadline updated successfully.", "exam": updated}


@router.patch("/api/exams/{id}/toggle")
def toggle_exam_status(id: int, current_user: dict = Depends(verify_auth)):
    """Toggles exam status between active and closed."""
    new_status = get_db().toggle_exam_status(id)
    if not new_status:
        raise HTTPException(status_code=404, detail="Exam not found.")
    return {"id": id, "status": new_status, "message": f"Exam status updated to {new_status}."}


@router.patch("/api/exams/{id}/status")
def update_exam_status(id: int, payload: dict, current_user: dict = Depends(verify_auth)):
    """Sets exam status explicitly to 'active' or 'closed'."""
    db = get_db()
    desired_status = (payload.get("status") or "").strip().lower()
    if desired_status not in ("active", "closed"):
        raise HTTPException(status_code=400, detail="Invalid status. Must be 'active' or 'closed'.")
    exam = db.get_exam_by_id(id, include_questions=False)
    if not exam:
        raise HTTPException(status_code=404, detail="Exam not found.")
    if exam["status"] != desired_status:
        db.toggle_exam_status(id)
    return {"id": id, "status": desired_status, "message": f"Exam status updated to {desired_status}."}


@router.delete("/api/exams/{id}")
def delete_exam(request: Request, id: int, current_user: dict = Depends(require_admin)):
    """Deletes an exam and cascades deletion to questions and submissions (Admin only)."""
    db = get_db()
    existing = db.get_exam_by_id(id, include_questions=False)
    deleted = db.delete_exam(id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Exam not found.")
    record_audit(
        request,
        current_user,
        "exam",
        "exam.delete",
        f"Deleted exam '{(existing or {}).get('title', id)}' ({(existing or {}).get('exam_code', '')})",
        entity_type="exam",
        entity_id=id,
    )
    return {"id": id, "message": "Exam deleted successfully."}


@router.get("/api/exams/{code}/qr")
def get_exam_qr_code(code: str, request: Request):
    """Generates and returns vector SVG QR code for an exam link."""
    exam = get_db().get_exam_by_code(code, include_questions=False)
    if not exam:
        raise HTTPException(status_code=404, detail="Exam not found.")

    base_url = str(request.base_url).rstrip('/')
    exam_url = f"{base_url}/exam/{code}"
    svg_content = generate_qr_svg(exam_url, size=240)
    return Response(content=svg_content, media_type="image/svg+xml")
