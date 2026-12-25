"""FastAPI dependencies for identity/scope enforcement and database access."""

from __future__ import annotations

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import verify_bearer_token
from app.db.session import ensure_user_exists, get_db


def get_current_owner(
    authorization: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> str:
    """Resolve authenticated owner_id. Enforces bearer tokens outside local single-user mode."""
    if settings.auth_mode == "local_single_user":
        owner_id = settings.default_owner_id
    else:
        if not authorization or not authorization.lower().startswith("bearer "):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "missing_bearer_token", "message": "Authorization bearer token required."},
            )
        token = authorization.split(" ", 1)[1].strip()
        owner_id = verify_bearer_token(token, settings.parsed_bearer_tokens())
        if not owner_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "invalid_bearer_token", "message": "Invalid authorization token."},
            )
    ensure_user_exists(db, owner_id)
    db.commit()
    return owner_id
