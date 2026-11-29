import secrets
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from backend.core.deps import (
    extract_bearer_token,
    get_app_password,
    get_client_ip,
    get_current_user,
    get_db,
    record_audit,
    user_to_response,
)
from backend.models import ChangePasswordRequest, TokenResponse, UserLogin
from backend.services.security import auth_rate_limiter, hash_password, session_manager, verify_password

router = APIRouter(tags=["auth"])


class AuthVerifyRequest(BaseModel):
    password: str


@router.get("/api/auth/status")
def auth_status(request: Request):
    """Returns whether authentication protection is active and if client is authenticated."""
    app_password = get_app_password()
    if not app_password:
        return {"protected": False, "authenticated": True, "user": {"username": "admin", "role": "admin"}}

    token = extract_bearer_token(request)
    if token:
        session = session_manager.get_session(token)
        if session:
            return {"protected": True, "authenticated": True, "user": session}

    header_pass = request.headers.get("x-app-password")
    is_legacy = bool(header_pass and secrets.compare_digest(header_pass.encode("utf-8"), app_password.encode("utf-8")))
    if is_legacy:
        return {"protected": True, "authenticated": True, "user": {"username": "admin", "role": "admin"}}

    return {"protected": True, "authenticated": False, "user": None}


@router.post("/api/auth/login", response_model=TokenResponse)
def auth_login(request: Request, payload: UserLogin):
    """Authenticates a user with rate limiting and issues a DB-persisted session token."""
    db = get_db()
    app_password = get_app_password()
    client_ip = get_client_ip(request)

    remaining_lockout = auth_rate_limiter.check_rate_limit(client_ip)
    if remaining_lockout is not None:
        raise HTTPException(
            status_code=429,
            detail=f"Too many failed attempts. Please wait {remaining_lockout} seconds before trying again.",
            headers={"Retry-After": str(remaining_lockout)},
        )

    username_clean = payload.username.strip()
    user = db.get_user_by_username(username_clean, case_sensitive=True)

    is_valid = False
    is_suspended = bool(user and not user.get("is_active"))
    if user and user.get("is_active"):
        if user.get("username") == username_clean:
            is_valid = verify_password(payload.password, user["password_hash"], user["salt"])
    elif not user and username_clean == "admin" and app_password:
        is_valid = secrets.compare_digest(payload.password.encode("utf-8"), app_password.encode("utf-8"))
        if is_valid:
            user = {
                "id": 1,
                "username": "admin",
                "display_name": "Administrator",
                "role": "admin",
                "is_active": True,
                "created_at": datetime.now(timezone.utc).isoformat(),
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }

    if is_suspended:
        record_audit(
            request,
            {"user_id": user["id"], "username": user["username"], "display_name": user["display_name"], "role": user["role"]},
            "account",
            "auth.login_blocked",
            f"Suspended account @{username_clean} attempted login",
            entity_type="user",
            entity_id=user["id"],
        )
        raise HTTPException(status_code=403, detail="This account has been suspended by an administrator.")

    if not is_valid or not user:
        record_audit(
            request,
            {"username": username_clean, "display_name": username_clean},
            "account",
            "auth.login_failed",
            f"Failed login attempt for username '{username_clean}'",
        )
        is_locked, lockout_secs = auth_rate_limiter.record_failure(client_ip)
        if is_locked:
            raise HTTPException(
                status_code=429,
                detail=f"Maximum failed attempts reached. Your IP is locked for {lockout_secs} seconds.",
                headers={"Retry-After": str(lockout_secs)},
            )
        raise HTTPException(status_code=401, detail="Invalid username or password.")

    auth_rate_limiter.record_success(client_ip)
    token = session_manager.create_session(
        user,
        ip_address=client_ip,
        user_agent=request.headers.get("user-agent", ""),
    )
    record_audit(
        request,
        {"user_id": user["id"], "username": user["username"], "display_name": user["display_name"], "role": user["role"]},
        "account",
        "auth.login",
        f"@{user['username']} signed in ({user['role']})",
        entity_type="user",
        entity_id=user["id"],
    )
    return TokenResponse(token=token, user=user_to_response(user))


@router.post("/api/auth/logout")
def auth_logout(request: Request):
    """Invalidates the caller's session token."""
    token = extract_bearer_token(request)
    if token:
        existing_session = session_manager.get_session(token)
        session_manager.destroy_session(token)
        if existing_session:
            record_audit(
                request,
                existing_session,
                "account",
                "auth.logout",
                f"@{existing_session.get('username')} signed out",
                entity_type="user",
                entity_id=existing_session.get("user_id"),
            )
    return {"success": True, "message": "Logged out successfully"}


@router.get("/api/auth/me")
def auth_me(current_user: dict = Depends(get_current_user)):
    """Returns currently authenticated user profile."""
    return {"user": current_user}


@router.post("/api/auth/change-password")
def auth_change_password(
    request: Request,
    payload: ChangePasswordRequest,
    current_user: dict = Depends(get_current_user),
):
    """Allows any logged-in user to change their own password (revokes other active sessions)."""
    db = get_db()
    user = db.get_user_by_id(current_user["user_id"])
    if not user:
        raise HTTPException(status_code=404, detail="User account not found.")

    if not verify_password(payload.old_password, user["password_hash"], user["salt"]):
        raise HTTPException(status_code=400, detail="Current password is incorrect.")

    new_hash, new_salt = hash_password(payload.new_password)
    db.update_user_password(user["id"], new_hash, new_salt)
    current_token = extract_bearer_token(request)
    session_manager.revoke_user_sessions(user["id"], exclude_token=current_token)
    record_audit(
        request,
        current_user,
        "account",
        "user.change_password",
        f"@{user['username']} changed their own password",
        entity_type="user",
        entity_id=user["id"],
    )
    return {"success": True, "message": "Password changed successfully."}


@router.post("/api/auth/verify")
def auth_verify(request: Request, payload: AuthVerifyRequest):
    """Legacy endpoint: verifies master passcode or admin password for backward compatibility."""
    db = get_db()
    app_password = get_app_password()
    client_ip = get_client_ip(request)
    remaining_lockout = auth_rate_limiter.check_rate_limit(client_ip)
    if remaining_lockout is not None:
        raise HTTPException(
            status_code=429,
            detail=f"Too many failed attempts. Please wait {remaining_lockout} seconds before trying again.",
            headers={"Retry-After": str(remaining_lockout)},
        )

    is_valid = False
    if app_password:
        is_valid = secrets.compare_digest(payload.password.encode("utf-8"), app_password.encode("utf-8"))

    if not is_valid:
        admin_user = db.get_user_by_username("admin")
        if admin_user:
            is_valid = verify_password(payload.password, admin_user["password_hash"], admin_user["salt"])

    if is_valid:
        auth_rate_limiter.record_success(client_ip)
        return {"success": True, "message": "Authenticated successfully"}

    is_locked, lockout_secs = auth_rate_limiter.record_failure(client_ip)
    if is_locked:
        raise HTTPException(
            status_code=429,
            detail=f"Maximum failed attempts reached. Your IP is locked for {lockout_secs} seconds.",
            headers={"Retry-After": str(lockout_secs)},
        )
    raise HTTPException(status_code=401, detail="Incorrect passcode. Please try again.")
