import os
import asyncio
import secrets
from typing import Optional
from fastapi import Depends, HTTPException, Request

from backend.models import UserResponse
from backend.services.security import session_manager


SUBMISSION_SEMAPHORE = asyncio.Semaphore(15)
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.dirname(__file__)))
STATIC_DIR = os.path.join(ROOT_DIR, "static")
TEMPLATE_DIR = os.path.join(ROOT_DIR, "templates")
os.makedirs(TEMPLATE_DIR, exist_ok=True)
TEMPLATE_FILE = os.path.join(TEMPLATE_DIR, "default_template.docx")


def get_db():
    """Returns active Database instance (resolves backend.main.db dynamically for test monkeypatching)."""
    import backend.main as main_module
    return main_module.db


def get_app_password() -> str:
    """Returns active APP_PASSWORD setting (resolves backend.main.APP_PASSWORD dynamically)."""
    import backend.main as main_module
    return main_module.APP_PASSWORD


def get_client_ip(request: Request) -> str:
    """Extracts client IP, checking X-Forwarded-For if behind a reverse proxy (e.g. Render)."""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "127.0.0.1"


def extract_bearer_token(request: Request) -> Optional[str]:
    auth_header = request.headers.get("Authorization")
    if auth_header and auth_header.startswith("Bearer "):
        return auth_header[7:].strip()
    return request.headers.get("x-auth-token") or request.query_params.get("auth_token")


def get_current_user(request: Request) -> dict:
    """
    Validates session token from Authorization: Bearer <token>, x-auth-token header,
    or auth_token query parameter. Falls back to APP_PASSWORD if provided.
    If APP_PASSWORD is empty (local dev/unprotected test mode), defaults to admin.
    """
    app_password = get_app_password()
    if not app_password:
        return {"user_id": 1, "username": "admin", "display_name": "Administrator", "role": "admin"}

    token = extract_bearer_token(request)
    if token:
        session = session_manager.get_session(token)
        if session:
            return session

    header_pass = request.headers.get("x-app-password")
    if header_pass and secrets.compare_digest(header_pass.encode("utf-8"), app_password.encode("utf-8")):
        return {"user_id": 1, "username": "admin", "display_name": "Administrator", "role": "admin"}

    if token and secrets.compare_digest(token.encode("utf-8"), app_password.encode("utf-8")):
        return {"user_id": 1, "username": "admin", "display_name": "Administrator", "role": "admin"}

    raise HTTPException(status_code=401, detail="Authentication required. Please log in.")


def require_admin(current_user: dict = Depends(get_current_user)) -> dict:
    """Enforces that the current authenticated user has the 'admin' role."""
    if current_user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Forbidden: Admin privileges required.")
    return current_user


def verify_auth(request: Request):
    """Legacy alias: ensures caller is an authenticated user."""
    return get_current_user(request)


def user_to_response(user: dict) -> UserResponse:
    return UserResponse(
        id=user["id"],
        username=user["username"],
        display_name=user["display_name"],
        role=user["role"],
        is_active=bool(user.get("is_active", True)),
        active_sessions=int(user.get("active_sessions", 0) or 0),
        last_active_at=user.get("last_active_at"),
        created_at=str(user["created_at"]),
        updated_at=str(user["updated_at"]),
    )


def record_audit(
    request: Optional[Request],
    actor: Optional[dict],
    category: str,
    action: str,
    summary: str,
    entity_type: str = "",
    entity_id: Optional[int] = None,
    diff: Optional[dict] = None,
    snapshot: Optional[dict] = None,
) -> Optional[int]:
    """Resilient audit log writer; logs warning on error without interrupting user requests."""
    try:
        ip = get_client_ip(request) if request is not None else ""
        return get_db().insert_audit_log(
            category=category,
            action=action,
            summary=summary,
            actor=actor,
            entity_type=entity_type,
            entity_id=entity_id,
            diff=diff,
            snapshot=snapshot,
            ip_address=ip,
        )
    except Exception as e:
        print(f"[Warning] Audit log insert failed ({action}): {e}")
        return None


def csv_safe_cell(val) -> str:
    """Neutralizes spreadsheet formula prefixes in exported CSV cells."""
    s = "" if val is None else str(val)
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + s
    return s
