import os
import secrets
import traceback
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles

from backend.core.deps import (
    STATIC_DIR,
    get_current_user,
    require_admin,
    verify_auth,
)
from backend.database import Database
from backend.routes import admin, auth, exams, questions
from backend.services.security import ensure_admin_user, session_manager

# Initialize database and default admin account
DB_PATH = os.environ.get("DATABASE_URL") or os.environ.get("QUESTION_BANK_DB", "questions.db")
db = Database(DB_PATH)
ensure_admin_user(db)
session_manager.bind_database(lambda: db)

# Legacy master passcode setting (kept for optional backward-compatibility)
APP_PASSWORD = os.environ.get("APP_PASSWORD", "").strip()
MAX_REQUEST_BODY_BYTES = 12 * 1024 * 1024  # 12 MB max payload guard


@asynccontextmanager
async def lifespan(app_instance: FastAPI):
    try:
        yield
    finally:
        if db is not None and hasattr(db, "close"):
            db.close()


app = FastAPI(
    title="Question Bank Manager",
    description="Smart Question Extraction, Deduplication & Word Paper Builder",
    version="1.0.0",
    lifespan=lifespan,
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; "
        "script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com; "
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com; "
        "img-src 'self' data: blob:; "
        "connect-src 'self' https://squire-way-app.onrender.com https://questionbank-studio.onrender.com;"
    )
    path = request.url.path
    if path == "/" or path.endswith(".html"):
        response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
    elif path.startswith("/static/"):
        response.headers["Cache-Control"] = "public, max-age=86400, stale-while-revalidate=3600"
    return response


raw_allowed = os.environ.get("ALLOWED_ORIGINS", "")
allowed_origins = [
    "https://squire-way-app.onrender.com",
    "https://questionbank-studio.onrender.com",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]
if raw_allowed:
    for o in raw_allowed.split(","):
        o_clean = o.strip()
        if o_clean and o_clean not in allowed_origins:
            allowed_origins.append(o_clean)

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)
app.add_middleware(GZipMiddleware, minimum_size=500)


@app.middleware("http")
async def limit_payload_size(request: Request, call_next):
    """Enforces a strict 12MB payload ceiling to prevent server memory saturation."""
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > MAX_REQUEST_BODY_BYTES:
                return JSONResponse(
                    status_code=413,
                    content={"detail": "Payload too large: Request exceeds 12MB limit. Please compress photos before uploading."},
                )
        except ValueError:
            pass
    return await call_next(request)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Global Sanitized Error Boundary: Prevents database strings/traces leaking to clients."""
    if isinstance(exc, HTTPException):
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail},
            headers=getattr(exc, "headers", None),
        )
    error_id = secrets.token_hex(4)
    print(f"[Error-Boundary-{error_id}] Unhandled exception at {request.method} {request.url.path}: {exc}")
    traceback.print_exc()
    return JSONResponse(
        status_code=500,
        content={
            "detail": f"An unexpected system condition occurred. Your data has been preserved. Please notify your instructor or support (Error Ref: {error_id})."
        },
    )


@app.get("/healthz")
def health_check():
    """Ultra-fast, zero-overhead health endpoint for container readiness and uptime pingers."""
    return {
        "status": "ok",
        "service": "squire-way-app",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


app.include_router(auth.router)
app.include_router(questions.router)
app.include_router(exams.router)
app.include_router(admin.router)


class CachedStaticFiles(StaticFiles):
    """Serves static assets with aggressive 1-day caching headers for versioned resources."""
    def file_response(self, *args, **kwargs) -> Response:
        resp = super().file_response(*args, **kwargs)
        resp.headers["Cache-Control"] = "public, max-age=86400, stale-while-revalidate=3600"
        return resp


if os.path.exists(STATIC_DIR):
    app.mount("/static", CachedStaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
def serve_index():
    index_path = os.path.join(STATIC_DIR, "index.html")
    if os.path.exists(index_path):
        response = FileResponse(index_path)
        response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
        return response
    return {"message": "Question Bank API is running. Static UI not found."}


@app.get("/exam/{exam_code}")
@app.get("/exam/{exam_code}/")
def serve_exam_room(exam_code: str):
    """Serves the distraction-free student exam room."""
    exam_html_path = os.path.join(STATIC_DIR, "exam.html")
    if os.path.exists(exam_html_path):
        response = FileResponse(exam_html_path)
        response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
        return response
    return JSONResponse(status_code=404, content={"detail": "Exam room UI not found."})


__all__ = ["app", "db", "APP_PASSWORD", "DB_PATH", "get_current_user", "require_admin", "verify_auth"]
