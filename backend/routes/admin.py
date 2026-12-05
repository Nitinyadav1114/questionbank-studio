import io
import csv
import json
import asyncio
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import Response

from backend.core.deps import csv_safe_cell, get_db, record_audit, require_admin, user_to_response
from backend.models import (
    AuditLogListResponse,
    ResetPasswordRequest,
    UserCreate,
    UserResponse,
    UserStatusRequest,
    UserUpdateRequest,
)
from backend.services.curator import curate_question_library
from backend.services.security import MAX_BATCH_SIZE_BYTES, hash_password, session_manager

router = APIRouter(tags=["admin"])


@router.get("/api/admin/users", response_model=List[UserResponse])
def admin_list_users(admin: dict = Depends(require_admin)):
    """Lists all registered users in the system with active session counts (Admin only)."""
    return [user_to_response(u) for u in get_db().list_users()]


@router.post("/api/admin/users", response_model=UserResponse)
def admin_create_user(request: Request, payload: UserCreate, admin: dict = Depends(require_admin)):
    """Creates a new user account (Admin only)."""
    db = get_db()
    clean_username = payload.username.strip()
    if not clean_username:
        raise HTTPException(status_code=400, detail="Username cannot be empty.")
    existing = db.get_user_by_username(clean_username, case_sensitive=False)
    if existing:
        raise HTTPException(status_code=400, detail=f"Username '{clean_username}' already exists.")

    pwd_hash, salt = hash_password(payload.password)
    user_id = db.create_user(
        username=clean_username,
        display_name=payload.display_name.strip() or clean_username,
        password_hash=pwd_hash,
        salt=salt,
        role=payload.role or "teacher",
    )
    user = db.get_user_by_id(user_id)
    record_audit(
        request,
        admin,
        "account",
        "user.create",
        f"Created account @{user['username']} ({user['role']})",
        entity_type="user",
        entity_id=user["id"],
        diff={"after": {"username": user["username"], "display_name": user["display_name"], "role": user["role"]}},
    )
    return user_to_response(user)


@router.patch("/api/admin/users/{user_id}", response_model=UserResponse)
def admin_update_user(
    request: Request,
    user_id: int,
    payload: UserUpdateRequest,
    admin: dict = Depends(require_admin),
):
    """Updates a user's display name and/or role (Admin only)."""
    db = get_db()
    target = db.get_user_by_id(user_id)
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")

    desired_role = payload.role.strip().lower() if payload.role is not None else None
    if desired_role is not None and desired_role not in ("admin", "teacher"):
        raise HTTPException(status_code=400, detail="Role must be 'admin' or 'teacher'.")

    if user_id == admin.get("user_id") and desired_role and desired_role != target["role"]:
        raise HTTPException(status_code=400, detail="Cannot change your own administrator role.")

    if target["role"] == "admin" and target["is_active"] and desired_role == "teacher":
        if db.count_active_admins() <= 1:
            raise HTTPException(status_code=400, detail="Cannot demote the last active administrator.")

    try:
        updated = db.update_user_profile(user_id, display_name=payload.display_name, role=desired_role)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    before_diff = {}
    after_diff = {}
    for field in ("display_name", "role"):
        if target.get(field) != updated.get(field):
            before_diff[field] = target.get(field)
            after_diff[field] = updated.get(field)

    if before_diff:
        if "role" in after_diff:
            session_manager.revoke_user_sessions(user_id)
        record_audit(
            request,
            admin,
            "account",
            "user.update",
            f"Updated @{updated['username']} ({', '.join(after_diff.keys())})",
            entity_type="user",
            entity_id=user_id,
            diff={"before": before_diff, "after": after_diff},
        )
    return user_to_response(updated)


@router.patch("/api/admin/users/{user_id}/status", response_model=UserResponse)
def admin_set_user_status(
    request: Request,
    user_id: int,
    payload: UserStatusRequest,
    admin: dict = Depends(require_admin),
):
    """Suspends or reactivates a user account (Admin only)."""
    db = get_db()
    target = db.get_user_by_id(user_id)
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")

    if user_id == admin.get("user_id") and not payload.is_active:
        raise HTTPException(status_code=400, detail="Cannot suspend your own active administrator account.")

    if target["role"] == "admin" and target["is_active"] and not payload.is_active:
        if db.count_active_admins() <= 1:
            raise HTTPException(status_code=400, detail="Cannot suspend the last active administrator.")

    updated = db.set_user_active(user_id, payload.is_active)
    if not payload.is_active:
        session_manager.revoke_user_sessions(user_id)

    action_name = "user.reactivate" if payload.is_active else "user.suspend"
    verb = "Reactivated" if payload.is_active else "Suspended"
    record_audit(
        request,
        admin,
        "account",
        action_name,
        f"{verb} account @{updated['username']}",
        entity_type="user",
        entity_id=user_id,
        diff={"before": {"is_active": target["is_active"]}, "after": {"is_active": updated["is_active"]}},
    )
    return user_to_response(updated)


@router.post("/api/admin/users/{user_id}/force-logout")
def admin_force_logout_user(
    request: Request,
    user_id: int,
    admin: dict = Depends(require_admin),
):
    """Revokes all active sessions for a user account (Admin only)."""
    target = get_db().get_user_by_id(user_id)
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    revoked = session_manager.revoke_user_sessions(user_id)
    record_audit(
        request,
        admin,
        "account",
        "user.force_logout",
        f"Forced sign-out for @{target['username']} ({revoked} session(s) terminated)",
        entity_type="user",
        entity_id=user_id,
    )
    return {"success": True, "revoked_sessions": revoked, "message": f"Terminated active sessions for @{target['username']}."}


@router.post("/api/admin/users/{user_id}/reset-password")
def admin_reset_user_password(
    request: Request,
    user_id: int,
    payload: ResetPasswordRequest,
    admin: dict = Depends(require_admin),
):
    """Resets a user's password and revokes their active sessions (Admin only)."""
    db = get_db()
    user = db.get_user_by_id(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    pwd_hash, salt = hash_password(payload.new_password)
    db.update_user_password(user_id, pwd_hash, salt)
    session_manager.revoke_user_sessions(user_id)
    record_audit(
        request,
        admin,
        "account",
        "user.reset_password",
        f"Reset password for @{user['username']}",
        entity_type="user",
        entity_id=user_id,
    )
    return {"success": True, "message": f"Password reset successfully for user '{user['username']}'."}


@router.delete("/api/admin/users/{user_id}")
def admin_delete_user(request: Request, user_id: int, admin: dict = Depends(require_admin)):
    """Deletes a user account (Admin only; cannot delete own account)."""
    if user_id == admin["user_id"]:
        raise HTTPException(status_code=400, detail="Cannot delete your own active administrator account.")

    db = get_db()
    user = db.get_user_by_id(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    if user["role"] == "admin" and user["is_active"] and db.count_active_admins() <= 1:
        raise HTTPException(status_code=400, detail="Cannot delete the last active administrator.")

    session_manager.revoke_user_sessions(user_id)
    db.delete_user(user_id)
    record_audit(
        request,
        admin,
        "account",
        "user.delete",
        f"Deleted account @{user['username']} ({user['role']})",
        entity_type="user",
        entity_id=user_id,
        diff={"before": {"username": user["username"], "display_name": user["display_name"], "role": user["role"]}},
    )
    return {"success": True, "message": f"User '{user['username']}' deleted successfully."}


@router.get("/api/admin/audit-logs", response_model=AuditLogListResponse)
def admin_get_audit_logs(
    category: Optional[str] = Query(None),
    actor_user_id: Optional[int] = Query(None),
    action: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    admin: dict = Depends(require_admin),
):
    """Returns paginated filterable audit log entries (Admin only)."""
    return get_db().query_audit_logs(
        category=category,
        actor_user_id=actor_user_id,
        action=action,
        search=q,
        page=page,
        page_size=page_size,
    )


@router.get("/api/admin/audit-logs/export")
def admin_export_audit_logs_csv(
    category: Optional[str] = Query(None),
    actor_user_id: Optional[int] = Query(None),
    action: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
    admin: dict = Depends(require_admin),
):
    """Exports matching audit log entries as a CSV report (Admin only)."""
    res = get_db().query_audit_logs(
        category=category,
        actor_user_id=actor_user_id,
        action=action,
        search=q,
        page=1,
        page_size=5000,
    )
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["ID", "Timestamp (UTC)", "Actor Username", "Actor Display Name", "Role", "Category", "Action", "Entity Type", "Entity ID", "Summary", "IP Address", "Diff JSON"])
    for item in res["items"]:
        writer.writerow([
            item["id"],
            csv_safe_cell(item["created_at"]),
            csv_safe_cell(item["actor_username"]),
            csv_safe_cell(item["actor_display_name"]),
            csv_safe_cell(item["actor_role"]),
            csv_safe_cell(item["category"]),
            csv_safe_cell(item["action"]),
            csv_safe_cell(item["entity_type"]),
            item["entity_id"] if item["entity_id"] is not None else "",
            csv_safe_cell(item["summary"]),
            csv_safe_cell(item["ip_address"]),
            csv_safe_cell(json.dumps(item["diff"], ensure_ascii=False) if item.get("diff") else ""),
        ])
    now_str = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    return Response(
        content=output.getvalue().encode("utf-8-sig"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="audit_logs_{now_str}.csv"'},
    )


@router.post("/api/admin/audit-logs/{log_id}/restore")
def admin_restore_from_audit_log(
    request: Request,
    log_id: int,
    admin: dict = Depends(require_admin),
):
    """1-Click restores deleted question(s) from an audit snapshot (Admin only)."""
    db = get_db()
    entry = db.get_audit_log_by_id(log_id)
    if not entry:
        raise HTTPException(status_code=404, detail="Audit log entry not found.")
    snap = entry.get("snapshot")
    if entry.get("action") not in ("question.delete", "question.bulk_delete") or not snap:
        raise HTTPException(status_code=400, detail="This audit entry does not contain a restorable deleted question snapshot.")

    snapshots = snap.get("questions", []) if isinstance(snap, dict) and isinstance(snap.get("questions"), list) else [snap]
    if not snapshots:
        raise HTTPException(status_code=400, detail="Snapshot contains no questions to restore.")

    restored_questions = []
    already_existed_count = 0
    for q_snap in snapshots:
        res = db.restore_deleted_question(q_snap, actor=admin)
        if res.get("question"):
            restored_questions.append(res["question"])
        if res.get("already_existed"):
            already_existed_count += 1

    first_id = restored_questions[0]["id"] if restored_questions else None
    db.mark_audit_log_restored(log_id, first_id or 0)
    record_audit(
        request,
        admin,
        "question",
        "question.restore",
        f"Restored {len(restored_questions)} deleted question(s) from Audit Log #{log_id}",
        entity_type="question",
        entity_id=first_id,
        diff={"source_audit_id": log_id, "restored_ids": [q["id"] for q in restored_questions]},
    )
    return {
        "success": True,
        "restored_count": len(restored_questions),
        "already_existed_count": already_existed_count,
        "questions": restored_questions,
        "message": f"Restored {len(restored_questions)} question(s) to the library.",
    }


@router.post("/api/admin/curate/preview", dependencies=[Depends(require_admin)])
async def preview_smart_curation():
    """Dry-run preview of Automated Smart Curation off the event loop (Admin only)."""
    return await asyncio.to_thread(curate_question_library, get_db(), dry_run=True, create_backup=False)


@router.post("/api/admin/curate/run")
async def run_smart_curation(request: Request, admin: dict = Depends(require_admin)):
    """Creates backup and runs Automated Smart Curation off the event loop (Admin only)."""
    report = await asyncio.to_thread(curate_question_library, get_db(), dry_run=False, create_backup=True)
    record_audit(
        request,
        admin,
        "question",
        "library.curate",
        f"Ran Smart Curate: {report.get('before_count', 0)} -> {report.get('after_count', 0)} questions ({report.get('duplicates_merged', 0)} merged, {report.get('dividers_dropped', 0)} dividers dropped)",
        entity_type="library",
        diff={
            "before_count": report.get("before_count"),
            "after_count": report.get("after_count"),
            "duplicates_merged": report.get("duplicates_merged"),
            "dividers_dropped": report.get("dividers_dropped"),
            "needs_review_count": report.get("needs_review_count"),
        },
    )
    return report


@router.get("/api/backup", dependencies=[Depends(require_admin)])
def export_backup(request: Request):
    """Exports entire questions database as a structured JSON file (Admin only)."""
    questions = get_db().get_all_questions_for_backup()
    now_str = datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_doc = {
        "app": "QuestionBank Studio",
        "version": "1.0",
        "exported_at": datetime.now().isoformat(),
        "total_questions": len(questions),
        "questions": questions,
    }
    content = json.dumps(backup_doc, indent=2, ensure_ascii=False)
    return Response(
        content=content,
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="questionbank_backup_{now_str}.json"'},
    )


@router.get("/api/admin/backup", dependencies=[Depends(require_admin)])
def export_full_system_backup():
    """Exports a complete disaster recovery backup (questions, exams, submissions, answers) as JSON (Admin only)."""
    backup_data = get_db().export_full_backup()
    now_str = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    content = json.dumps(backup_data, indent=2, ensure_ascii=False)
    return Response(
        content=content,
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="squire_way_full_backup_{now_str}.json"'},
    )


@router.post("/api/restore", dependencies=[Depends(require_admin)])
async def import_backup(file: UploadFile = File(...)):
    """Restores/merges questions from an uploaded JSON backup file using batched transactions (Admin only)."""
    content = await file.read()
    if len(content) > MAX_BATCH_SIZE_BYTES:
        raise HTTPException(status_code=413, detail="Backup file exceeds maximum allowed size of 50 MB.")

    try:
        data = json.loads(content.decode("utf-8"))
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid JSON file: {str(e)}")

    questions = data.get("questions") if isinstance(data, dict) else (data if isinstance(data, list) else None)
    if questions is None or not isinstance(questions, list):
        raise HTTPException(status_code=400, detail="Invalid backup format. Expected a 'questions' list.")

    stats = await asyncio.to_thread(get_db().restore_questions_from_backup, questions)
    return {
        "message": f"Backup restored: {stats['restored']} new added, {stats['merged']} duplicates merged.",
        "stats": stats,
    }
