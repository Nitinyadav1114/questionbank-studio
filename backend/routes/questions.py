import os
import re
import asyncio
from typing import List, Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import StreamingResponse

from backend.core.deps import TEMPLATE_FILE, get_db, record_audit, require_admin, verify_auth
from backend.models import (
    AutoPickRequest,
    BulkDeleteRequest,
    BulkUpdateQuestionsRequest,
    ConfirmImportRequest,
    ExportRequest,
    MergeQuestionsRequest,
    QuestionCreate,
    QuestionUpdate,
    UploadStatsResponse,
    UploadSummary,
)
from backend.services.curator import infer_question_metadata
from backend.services.dedup import clean_question_text, normalize_question_text
from backend.services.exporter import generate_pdf_document, generate_word_document
from backend.services.parser import extract_structured_questions_from_file
from backend.services.security import MAX_BATCH_SIZE_BYTES, MAX_FILE_SIZE_BYTES, validate_file_magic_bytes

router = APIRouter(tags=["questions"])


def _validate_upload_files_sync_headers(filename: str, content: bytes, total_batch_size: int) -> int:
    ext = filename.lower()
    if not (ext.endswith(".docx") or ext.endswith(".pdf")):
        raise HTTPException(status_code=400, detail=f"File '{filename}' is not a supported format (.docx or .pdf).")

    file_size = len(content)
    if file_size > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File '{filename}' exceeds maximum allowed size of 20 MB ({file_size / (1024*1024):.1f} MB).",
        )

    new_batch_size = total_batch_size + file_size
    if new_batch_size > MAX_BATCH_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Upload batch exceeds maximum allowed size of 50 MB ({new_batch_size / (1024*1024):.1f} MB).",
        )

    is_valid, err_msg = validate_file_magic_bytes(filename, content)
    if not is_valid:
        raise HTTPException(status_code=400, detail=err_msg)
    return new_batch_size


def _compute_question_diff(before: Optional[dict], after: Optional[dict]) -> Optional[dict]:
    if not before or not after:
        return None
    fields = [
        "question_text", "class_level", "subject", "topic",
        "question_type", "difficulty", "default_marks",
        "needs_review", "review_reason",
    ]
    before_diff = {}
    after_diff = {}
    for f in fields:
        if before.get(f) != after.get(f):
            before_diff[f] = before.get(f)
            after_diff[f] = after.get(f)
    if not before_diff:
        return None
    return {"before": before_diff, "after": after_diff}


@router.post("/api/upload/preview", dependencies=[Depends(verify_auth)])
async def preview_upload_files(
    files: List[UploadFile] = File(...),
    subject: str = Form(""),
    topic: str = Form(""),
    class_level: str = Form(""),
):
    """
    Parses uploaded .docx/.pdf files off the event loop using the Smart Sanitizer
    and returns a preview payload showing duplicates vs new questions before saving.
    """
    db = get_db()
    total_batch_size = 0
    validated_files = []

    for file in files:
        filename = file.filename or "unknown_file"
        content = await file.read()
        total_batch_size = _validate_upload_files_sync_headers(filename, content, total_batch_size)
        validated_files.append((filename, content))

    preview_items = []
    total_dropped = 0
    temp_counter = 1

    for filename, content in validated_files:
        try:
            structured_items, dropped_cnt = await asyncio.to_thread(
                extract_structured_questions_from_file,
                filename,
                content,
                default_subject=subject.strip(),
                default_topic=topic.strip(),
                default_class=class_level.strip(),
            )
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Failed parsing file '{filename}': {str(e)}")

        total_dropped += dropped_cnt
        for it in structured_items:
            preview_items.append({
                "temp_id": temp_counter,
                "source_filename": filename,
                "include": True,
                **it,
            })
            temp_counter += 1

    norms = [it["normalized_text"] for it in preview_items if it.get("normalized_text")]
    existing_map = await asyncio.to_thread(db.find_existing_normalized_map, norms)

    seen_in_batch = set()
    new_count = 0
    dup_count = 0
    review_count = 0

    for it in preview_items:
        nt = it.get("normalized_text", "")
        existing = existing_map.get(nt)
        if existing:
            it["is_duplicate"] = True
            it["existing_id"] = existing["id"]
            it["existing_frequency"] = existing["frequency"]
            dup_count += 1
        elif nt in seen_in_batch:
            it["is_duplicate"] = True
            it["existing_id"] = None
            it["existing_frequency"] = 1
            dup_count += 1
        else:
            it["is_duplicate"] = False
            it["existing_id"] = None
            it["existing_frequency"] = 0
            new_count += 1
        if nt:
            seen_in_batch.add(nt)
        if it.get("needs_review"):
            review_count += 1

    return {
        "total_files": len(files),
        "total_extracted": len(preview_items),
        "new_count": new_count,
        "duplicate_count": dup_count,
        "needs_review_count": review_count,
        "dropped_dividers_count": total_dropped,
        "items": preview_items,
    }


@router.post("/api/upload/confirm", response_model=UploadStatsResponse)
def confirm_upload_import(
    request: Request,
    payload: ConfirmImportRequest,
    current_user: dict = Depends(verify_auth),
):
    """Saves teacher-reviewed items from Pre-Import Preview in a single batched DB transaction."""
    db = get_db()
    batch_items = []
    for item in payload.items:
        if not item.include:
            continue
        clean_text = clean_question_text(item.question_text)
        if not clean_text:
            continue
        norm_text = normalize_question_text(clean_text)
        if not norm_text:
            continue
        src = (item.source_filename or "Uploaded File").strip()
        batch_items.append({
            "question_text": clean_text,
            "normalized_text": norm_text,
            "subject": (item.subject or "").strip(),
            "topic": (item.topic or "").strip(),
            "source_filename": src,
            "class_level": (item.class_level or "").strip(),
            "question_type": (item.question_type or "").strip(),
            "difficulty": (item.difficulty or "").strip(),
            "default_marks": item.default_marks,
            "needs_review": bool(item.needs_review),
            "review_reason": (item.review_reason or "").strip(),
        })

    batch_res = db.batch_upsert_questions(batch_items, actor=current_user)
    file_stats = {}
    for _, is_merged, src in batch_res["results"]:
        st = file_stats.setdefault(src, {"extracted": 0, "new_added": 0, "duplicates_merged": 0})
        st["extracted"] += 1
        if is_merged:
            st["duplicates_merged"] += 1
        else:
            st["new_added"] += 1

    file_summaries = [
        UploadSummary(
            filename=fname,
            extracted=st["extracted"],
            new_added=st["new_added"],
            duplicates_merged=st["duplicates_merged"],
        )
        for fname, st in file_stats.items()
    ]
    total_new = batch_res["new_count"]
    total_merged = batch_res["merged_count"]
    total_extracted = total_new + total_merged

    record_audit(
        request,
        current_user,
        "question",
        "question.import_confirm",
        f"Imported {total_new} new, merged {total_merged} duplicate(s) from {len(file_summaries)} file(s)",
        entity_type="question",
        diff={"files": [f.filename for f in file_summaries], "new": total_new, "merged": total_merged},
    )

    return UploadStatsResponse(
        total_files=len(file_summaries),
        total_extracted=total_extracted,
        total_new=total_new,
        total_merged=total_merged,
        file_summaries=file_summaries,
    )


@router.post("/api/upload", response_model=UploadStatsResponse)
async def upload_files(
    request: Request,
    files: List[UploadFile] = File(...),
    subject: str = Form(""),
    topic: str = Form(""),
    class_level: str = Form(""),
    current_user: dict = Depends(verify_auth),
):
    """
    Upload one or more .docx/.pdf files directly using non-blocking parsing threads
    and a single batched DB transaction.
    """
    db = get_db()
    total_batch_size = 0
    validated_files = []

    for file in files:
        filename = file.filename or "unknown_file"
        content = await file.read()
        total_batch_size = _validate_upload_files_sync_headers(filename, content, total_batch_size)
        validated_files.append((filename, content))

    batch_items = []
    file_extracted_counts = {}
    ordered_filenames = []

    for filename, content in validated_files:
        try:
            structured_items, _ = await asyncio.to_thread(
                extract_structured_questions_from_file,
                filename,
                content,
                default_subject=subject.strip(),
                default_topic=topic.strip(),
                default_class=class_level.strip(),
            )
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Failed parsing file '{filename}': {str(e)}")

        ordered_filenames.append(filename)
        file_extracted_counts[filename] = len(structured_items)
        for it in structured_items:
            clean_text = it.get("question_text") or ""
            norm_text = it.get("normalized_text") or normalize_question_text(clean_text)
            if not clean_text or not norm_text:
                continue
            batch_items.append({
                "question_text": clean_text,
                "normalized_text": norm_text,
                "subject": it.get("subject", subject.strip()),
                "topic": it.get("topic", topic.strip()),
                "source_filename": filename,
                "class_level": it.get("class_level", class_level.strip()),
                "question_type": it.get("question_type", ""),
                "difficulty": it.get("difficulty", ""),
                "default_marks": it.get("default_marks"),
                "needs_review": bool(it.get("needs_review", False)),
                "review_reason": it.get("review_reason", ""),
            })

    batch_res = await asyncio.to_thread(db.batch_upsert_questions, batch_items, actor=current_user)
    per_file_counts = {fn: {"new": 0, "merged": 0} for fn in ordered_filenames}
    for _, is_merged, src in batch_res["results"]:
        bucket = per_file_counts.setdefault(src, {"new": 0, "merged": 0})
        if is_merged:
            bucket["merged"] += 1
        else:
            bucket["new"] += 1

    file_summaries: List[UploadSummary] = [
        UploadSummary(
            filename=fn,
            extracted=file_extracted_counts.get(fn, 0),
            new_added=per_file_counts.get(fn, {}).get("new", 0),
            duplicates_merged=per_file_counts.get(fn, {}).get("merged", 0),
        )
        for fn in ordered_filenames
    ]

    total_extracted = sum(file_extracted_counts.values())
    total_new = batch_res["new_count"]
    total_merged = batch_res["merged_count"]

    record_audit(
        request,
        current_user,
        "question",
        "question.upload",
        f"Uploaded {len(files)} file(s): {total_new} new, {total_merged} merged",
        entity_type="question",
        diff={"files": [f.filename for f in file_summaries], "new": total_new, "merged": total_merged},
    )

    return UploadStatsResponse(
        total_files=len(files),
        total_extracted=total_extracted,
        total_new=total_new,
        total_merged=total_merged,
        file_summaries=file_summaries,
    )


@router.get("/api/questions")
def get_questions(
    search: Optional[str] = Query(None),
    subject: Optional[str] = Query(None),
    topic: Optional[str] = Query(None),
    source: Optional[str] = Query(None),
    class_level: Optional[str] = Query(None),
    question_type: Optional[str] = Query(None),
    difficulty: Optional[str] = Query(None),
    needs_review: Optional[bool] = Query(None),
    sort_by: str = Query("recent"),
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
):
    """Returns paginated questions with rich search, filtering, and sorting."""
    return get_db().get_questions(
        search=search,
        subject=subject,
        topic=topic,
        source=source,
        class_level=class_level,
        question_type=question_type,
        difficulty=difficulty,
        needs_review=needs_review,
        sort_by=sort_by,
        page=page,
        limit=limit,
    )


@router.post("/api/questions")
def create_manual_question(
    request: Request,
    payload: QuestionCreate,
    current_user: dict = Depends(verify_auth),
):
    """Manually add a single question with exact-match deduplication."""
    db = get_db()
    clean_text = clean_question_text(payload.question_text)
    if not clean_text:
        raise HTTPException(status_code=400, detail="Question text cannot be empty.")

    norm_text = normalize_question_text(clean_text)
    source_name = payload.source.strip() if payload.source and payload.source.strip() else "Manual Entry"

    inferred = infer_question_metadata(
        cleaned_text=clean_text,
        sources=[source_name],
        existing_subject=payload.subject.strip() if payload.subject else "",
        existing_topic=payload.topic.strip() if payload.topic else "",
        existing_class=payload.class_level.strip() if payload.class_level else "",
        explicit_marks=payload.default_marks,
    )

    qid, is_merged = db.upsert_question(
        question_text=clean_text,
        normalized_text=norm_text,
        subject=(payload.subject.strip() if payload.subject else "") or inferred["subject"],
        topic=(payload.topic.strip() if payload.topic else "") or inferred["topic"],
        source_filename=source_name,
        class_level=(payload.class_level.strip() if payload.class_level else "") or inferred["class_level"],
        question_type=(payload.question_type.strip() if payload.question_type else "") or inferred["question_type"],
        difficulty=(payload.difficulty.strip() if payload.difficulty else "") or inferred["difficulty"],
        default_marks=payload.default_marks if payload.default_marks is not None else inferred["default_marks"],
        needs_review=bool(payload.needs_review) if payload.needs_review is not None else False,
        review_reason=(payload.review_reason or "").strip(),
        actor=current_user,
    )

    snippet = (clean_text[:70] + "...") if len(clean_text) > 70 else clean_text
    record_audit(
        request,
        current_user,
        "question",
        "question.create",
        f"{'Merged duplicate' if is_merged else 'Added'} Q#{qid}: {snippet}",
        entity_type="question",
        entity_id=qid,
    )

    return {
        "id": qid,
        "is_merged": is_merged,
        "message": "Duplicate detected: Merged into existing question and increased frequency counter." if is_merged else "Question added to library successfully.",
    }


@router.get("/api/questions/duplicates", dependencies=[Depends(verify_auth)])
def find_duplicate_questions(
    threshold: float = Query(0.80, ge=0.5, le=1.0),
    limit_groups: int = Query(40, ge=1, le=100),
):
    """Finds potential near-duplicate question groups for teacher review & merging."""
    groups = get_db().find_potential_duplicates(threshold=threshold, limit_groups=limit_groups)
    return {"total_groups": len(groups), "groups": groups}


@router.post("/api/questions/bulk-update")
def bulk_update_questions(
    request: Request,
    payload: BulkUpdateQuestionsRequest,
    current_user: dict = Depends(verify_auth),
):
    """Bulk updates structured tags/marks/review status for selected questions (Teacher & Admin)."""
    count = get_db().bulk_update_questions(
        question_ids=payload.question_ids,
        subject=payload.subject.strip() if payload.subject is not None else None,
        topic=payload.topic.strip() if payload.topic is not None else None,
        class_level=payload.class_level.strip() if payload.class_level is not None else None,
        question_type=payload.question_type.strip() if payload.question_type is not None else None,
        difficulty=payload.difficulty.strip() if payload.difficulty is not None else None,
        default_marks=payload.default_marks,
        needs_review=payload.needs_review,
        review_reason=payload.review_reason,
        actor=current_user,
    )
    if count > 0:
        changed = {
            k: v for k, v in {
                "subject": payload.subject,
                "topic": payload.topic,
                "class_level": payload.class_level,
                "question_type": payload.question_type,
                "difficulty": payload.difficulty,
                "default_marks": payload.default_marks,
                "needs_review": payload.needs_review,
            }.items() if v is not None
        }
        action_type = "question.approve" if (payload.needs_review is False and len(changed) == 1) else "question.bulk_update"
        verb = "Bulk approved" if action_type == "question.approve" else "Bulk updated"
        record_audit(
            request,
            current_user,
            "question",
            action_type,
            f"{verb} {count} question(s) ({', '.join(changed.keys())})",
            entity_type="question",
            diff={"question_ids": payload.question_ids[:50], "updated_count": count, "after": changed},
        )
    return {"message": f"Updated {count} question(s) successfully.", "updated_count": count}


@router.post("/api/questions/merge")
def merge_duplicate_questions(
    request: Request,
    payload: MergeQuestionsRequest,
    current_user: dict = Depends(verify_auth),
):
    """Merges selected duplicate questions into target_id (Teacher & Admin)."""
    cleaned_merged = None
    norm_merged = None
    if payload.merged_text is not None and payload.merged_text.strip():
        cleaned_merged = clean_question_text(payload.merged_text)
        norm_merged = normalize_question_text(cleaned_merged)
        if not cleaned_merged or not norm_merged:
            raise HTTPException(status_code=400, detail="Merged question text cannot be empty.")

    try:
        merged = get_db().merge_questions(
            target_id=payload.target_id,
            source_ids=payload.source_ids,
            merged_text=cleaned_merged,
            merged_normalized_text=norm_merged,
            actor=current_user,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    if not merged:
        raise HTTPException(status_code=404, detail="Target question not found.")

    record_audit(
        request,
        current_user,
        "question",
        "question.merge",
        f"Merged {len(payload.source_ids)} duplicate(s) into Q#{payload.target_id}",
        entity_type="question",
        entity_id=payload.target_id,
        diff={"target_id": payload.target_id, "merged_source_ids": payload.source_ids},
    )

    return {
        "message": f"Merged {len(payload.source_ids)} duplicate(s) into question #{payload.target_id}.",
        "question": merged,
    }


@router.post("/api/questions/auto-pick", dependencies=[Depends(verify_auth)])
def auto_pick_paper_questions(payload: AutoPickRequest):
    """1-Click Auto-Pick Paper Builder endpoint (Teacher & Admin)."""
    return get_db().auto_pick_questions(
        class_level=payload.class_level,
        subject=payload.subject,
        topics=payload.topics,
        question_type=payload.question_type,
        difficulty=payload.difficulty,
        count=payload.count,
        target_marks=payload.target_marks,
        prefer_most_repeated=payload.prefer_most_repeated,
        spread_topics=payload.spread_topics,
        exclude_needs_review=payload.exclude_needs_review,
        exclude_ids=payload.exclude_ids,
    )


@router.post("/api/questions/by-ids")
def get_questions_by_ids(req: ExportRequest):
    """Returns full question details for a list of IDs in the exact requested order."""
    return get_db().get_questions_by_ids(req.question_ids)


@router.post("/api/questions/bulk-delete")
def bulk_delete_questions(
    request: Request,
    payload: BulkDeleteRequest,
    admin: dict = Depends(require_admin),
):
    """Deletes multiple questions and records recovery snapshots (Admin only)."""
    db = get_db()
    snapshots = db.get_questions_by_ids(payload.question_ids)
    count = db.delete_questions(payload.question_ids)
    if count > 0:
        record_audit(
            request,
            admin,
            "question",
            "question.bulk_delete",
            f"Bulk deleted {count} question(s)",
            entity_type="question",
            diff={"deleted_ids": [q["id"] for q in snapshots], "count": count},
            snapshot={"questions": snapshots} if snapshots else None,
        )
    return {"message": f"Successfully deleted {count} questions.", "deleted_count": count}


@router.put("/api/questions/{question_id}")
def update_question(
    request: Request,
    question_id: int,
    payload: QuestionUpdate,
    current_user: dict = Depends(verify_auth),
):
    """Updates question text and structured metadata with diff audit logging (Teacher & Admin)."""
    db = get_db()
    before_list = db.get_questions_by_ids([question_id])
    before_q = before_list[0] if before_list else None
    if not before_q:
        raise HTTPException(status_code=404, detail="Question not found")

    norm_text = None
    cleaned_text = None
    if payload.question_text is not None:
        cleaned_text = clean_question_text(payload.question_text)
        if not cleaned_text:
            raise HTTPException(status_code=400, detail="Question text cannot be empty.")
        norm_text = normalize_question_text(cleaned_text)

    try:
        success = db.update_question(
            question_id=question_id,
            question_text=cleaned_text,
            normalized_text=norm_text,
            subject=payload.subject.strip() if payload.subject is not None else None,
            topic=payload.topic.strip() if payload.topic is not None else None,
            class_level=payload.class_level.strip() if payload.class_level is not None else None,
            question_type=payload.question_type.strip() if payload.question_type is not None else None,
            difficulty=payload.difficulty.strip() if payload.difficulty is not None else None,
            default_marks=payload.default_marks,
            clear_default_marks=bool(payload.clear_default_marks),
            needs_review=payload.needs_review,
            review_reason=payload.review_reason.strip() if payload.review_reason is not None else None,
            actor=current_user,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    if not success:
        raise HTTPException(status_code=404, detail="Question not found")

    after_list = db.get_questions_by_ids([question_id])
    after_q = after_list[0] if after_list else None
    diff_obj = _compute_question_diff(before_q, after_q)
    was_approved = bool(before_q.get("needs_review") and after_q and not after_q.get("needs_review"))
    action_type = "question.approve" if was_approved else "question.update"
    snippet_src = (after_q or before_q).get("question_text", "")
    snippet = (snippet_src[:65] + "...") if len(snippet_src) > 65 else snippet_src
    if diff_obj or was_approved:
        changed_cols = ", ".join((diff_obj or {}).get("after", {}).keys()) or "needs_review"
        verb = "Approved" if was_approved else "Edited"
        record_audit(
            request,
            current_user,
            "question",
            action_type,
            f"{verb} Q#{question_id} ({changed_cols}): {snippet}",
            entity_type="question",
            entity_id=question_id,
            diff=diff_obj,
        )
    return {"message": "Question updated successfully"}


@router.delete("/api/questions/{question_id}")
def delete_question(
    request: Request,
    question_id: int,
    admin: dict = Depends(require_admin),
):
    """Deletes a question from the library and saves recovery snapshot to Audit Log (Admin only)."""
    db = get_db()
    existing_list = db.get_questions_by_ids([question_id])
    snapshot_q = existing_list[0] if existing_list else None
    success = db.delete_question(question_id)
    if not success:
        raise HTTPException(status_code=404, detail="Question not found")

    q_text = (snapshot_q or {}).get("question_text", "")
    snippet = (q_text[:70] + "...") if len(q_text) > 70 else q_text
    record_audit(
        request,
        admin,
        "question",
        "question.delete",
        f"Deleted Q#{question_id}: {snippet}",
        entity_type="question",
        entity_id=question_id,
        diff={"before": {"subject": (snapshot_q or {}).get("subject", ""), "topic": (snapshot_q or {}).get("topic", ""), "class_level": (snapshot_q or {}).get("class_level", "")}},
        snapshot=snapshot_q,
    )
    return {"message": "Question deleted successfully"}


@router.get("/api/metadata")
def get_metadata():
    """Returns cached metadata (classes, subjects, topics, types, difficulties, sources, and stats)."""
    return get_db().get_metadata()


@router.post("/api/export")
async def export_questions(payload: ExportRequest):
    """Generates .docx or .pdf question papers asynchronously without blocking the event loop."""
    db = get_db()
    export_rows = []

    if payload.items:
        id_list = [it.question_id for it in payload.items if it.item_type != "section" and it.question_id]
        db_map = {q["id"]: q for q in db.get_questions_by_ids(id_list)} if id_list else {}

        for it in payload.items:
            if it.item_type == "section":
                sec_title = (it.section_title or it.question_text or "").strip()
                if sec_title:
                    export_rows.append({"item_type": "section", "section_title": sec_title})
            else:
                q_obj = db_map.get(it.question_id) if it.question_id else None
                q_text = (it.question_text or "").strip() or (q_obj["question_text"] if q_obj else "")
                if not q_text:
                    continue
                marks = it.marks if it.marks is not None else (q_obj.get("default_marks") if q_obj else None)
                export_rows.append({"item_type": "question", "question_text": q_text, "marks": marks})
    else:
        questions = db.get_questions_by_ids(payload.question_ids)
        for q in questions:
            export_rows.append({"item_type": "question", "question_text": q["question_text"], "marks": q.get("default_marks")})

    if not any(r.get("item_type") != "section" for r in export_rows):
        raise HTTPException(status_code=400, detail="No valid questions found for export.")

    fmt = (payload.format or "docx").lower().strip()
    hdr_dict = payload.paper_header.model_dump() if payload.paper_header else None
    title = ((hdr_dict or {}).get("exam_title") or payload.title or "").strip()
    base_name = re.sub(r'[^a-zA-Z0-9_-]', '_', title) if title else "Question_Paper"
    use_tmpl = bool(payload.use_template)

    if fmt == "pdf":
        stream = await asyncio.to_thread(
            generate_pdf_document,
            export_rows,
            title=title,
            use_template=use_tmpl,
            paper_header=hdr_dict,
            show_marks=bool(payload.show_marks),
        )
        filename = f"{base_name}.pdf"
        media_type = "application/pdf"
    else:
        stream = await asyncio.to_thread(
            generate_word_document,
            export_rows,
            title=title,
            use_template=use_tmpl,
            paper_header=hdr_dict,
            show_marks=bool(payload.show_marks),
        )
        filename = f"{base_name}.docx"
        media_type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

    return StreamingResponse(
        stream,
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/api/template/info")
def get_template_info():
    """Returns status and information about the default printout template."""
    exists = os.path.exists(TEMPLATE_FILE)
    return {
        "exists": exists,
        "name": "Default_page.docx" if exists else None,
        "description": "A4 Size, 0.5-inch margins, double-line page border, Times New Roman" if exists else "None",
    }


@router.post("/api/template/upload", dependencies=[Depends(require_admin)])
async def upload_custom_template(file: UploadFile = File(...)):
    """Uploads or replaces the default printout page template (.docx) (Admin only)."""
    if not file.filename.lower().endswith(".docx"):
        raise HTTPException(status_code=400, detail="Template file must be a .docx Word document.")

    content = await file.read()
    if len(content) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(status_code=413, detail="Template file exceeds maximum allowed size of 20 MB.")

    is_valid, err_msg = validate_file_magic_bytes(file.filename, content)
    if not is_valid:
        raise HTTPException(status_code=400, detail=err_msg)

    with open(TEMPLATE_FILE, "wb") as f:
        f.write(content)

    return {"message": "Default template updated successfully!", "filename": file.filename}
