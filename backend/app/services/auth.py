"""Authentication business logic — registration, login, token management."""

import hashlib
import logging
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

import httpx
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.password_reset_token import PasswordResetToken
from app.models.user import User
from app.schemas.auth import RegisterRequest

logger = logging.getLogger(__name__)

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(password: str) -> str:
    """Hash a plain-text password with bcrypt."""
    return pwd_context.hash(password)


def verify_password(plain: str, hashed: str) -> bool:
    """Verify a plain-text password against a bcrypt hash."""
    return pwd_context.verify(plain, hashed)


def create_access_token(user_id: uuid.UUID, auth_version: int = 0) -> str:
    """Create a signed JWT access token for the given user."""
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.JWT_EXPIRE_MINUTES)
    payload = {
        "sub": str(user_id),
        "ver": auth_version,
        "exp": expire,
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> uuid.UUID | None:
    """Decode and validate a JWT, returning the user ID or None."""
    try:
        payload = jwt.decode(
            token, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM]
        )
        sub: str | None = payload.get("sub")
        if sub is None:
            return None
        return uuid.UUID(sub)
    except (JWTError, ValueError):
        return None


def decode_access_token_version(token: str) -> int | None:
    """Read the optional session version, treating older tokens as version zero."""
    try:
        payload = jwt.decode(
            token, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM]
        )
        version = payload.get("ver", 0)
        return version if isinstance(version, int) and version >= 0 else None
    except JWTError:
        return None


async def get_user_by_email(db: AsyncSession, email: str) -> User | None:
    """Look up a user by email address."""
    result = await db.execute(select(User).where(User.email == email))
    return result.scalar_one_or_none()


async def get_user_by_id(db: AsyncSession, user_id: uuid.UUID) -> User | None:
    """Look up a user by primary key."""
    result = await db.execute(select(User).where(User.id == user_id))
    return result.scalar_one_or_none()


async def register_user(db: AsyncSession, data: RegisterRequest) -> User:
    """Create a new user account. Raises ValueError if email is taken."""
    existing = await get_user_by_email(db, data.email)
    if existing:
        raise ValueError("An account with this email already exists.")

    user = User(
        email=data.email,
        full_name=data.full_name,
        hashed_password=hash_password(data.password),
        role="patient",
    )
    db.add(user)
    await db.flush()
    await db.refresh(user)

    from app.services.profiles import ensure_default_profile
    await ensure_default_profile(db, user.id, user.full_name)

    return user


async def authenticate_user(
    db: AsyncSession, email: str, password: str
) -> User | None:
    """Verify credentials. Returns the user or None."""
    user = await get_user_by_email(db, email)
    if user is None or not verify_password(password, user.hashed_password):
        return None
    return user


def _hash_reset_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


async def create_password_reset(
    db: AsyncSession, email: str
) -> tuple[str, str] | None:
    """Create a single-use reset link for an existing account; never return the raw token."""
    normalized_email = str(email).strip().casefold()
    result = await db.execute(select(User).where(func.lower(User.email) == normalized_email))
    user = result.scalar_one_or_none()
    if user is None:
        return None

    now = datetime.now(timezone.utc)
    recent = await db.execute(
        select(PasswordResetToken.id).where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.created_at >= now - timedelta(minutes=1),
            PasswordResetToken.used_at.is_(None),
        )
    )
    if recent.scalar_one_or_none() is not None:
        return None

    # Keep only the newest outstanding link for this account.
    await db.execute(delete(PasswordResetToken).where(PasswordResetToken.user_id == user.id))

    raw_token = secrets.token_urlsafe(32)
    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=_hash_reset_token(raw_token),
            expires_at=now + timedelta(minutes=settings.PASSWORD_RESET_TOKEN_TTL_MINUTES),
        )
    )
    await db.commit()

    reset_url = (
        f"{settings.FRONTEND_BASE_URL.rstrip('/')}/reset-password?token="
        f"{quote(raw_token, safe='')}"
    )
    return str(user.email), reset_url


async def send_password_reset_email(email: str, reset_url: str) -> None:
    """Deliver a reset link with Resend, or log it only in non-production environments."""
    if not settings.RESEND_API_KEY or not settings.PASSWORD_RESET_FROM_EMAIL:
        if settings.ENVIRONMENT.lower() == "production":
            logger.error(
                "Password reset email is not configured; set RESEND_API_KEY and "
                "PASSWORD_RESET_FROM_EMAIL in the deployment environment."
            )
        else:
            logger.info("Local password reset link: %s", reset_url)
        return

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(
                "https://api.resend.com/emails",
                headers={"Authorization": f"Bearer {settings.RESEND_API_KEY}"},
                json={
                    "from": settings.PASSWORD_RESET_FROM_EMAIL,
                    "to": [email],
                    "subject": "Reset your Health Companion password",
                    "html": (
                        '<p>We received a request to reset your password.</p>'
                        f'<p><a href="{reset_url}">Choose a new password</a></p>'
                        '<p>This link expires in '
                        f'{settings.PASSWORD_RESET_TOKEN_TTL_MINUTES} minutes. '
                        "If you did not request this, you can ignore this email.</p>"
                    ),
                    "text": (
                        "We received a request to reset your password.\n\n"
                        f"Choose a new password: {reset_url}\n\n"
                        f"This link expires in {settings.PASSWORD_RESET_TOKEN_TTL_MINUTES} minutes. "
                        "If you did not request this, you can ignore this email."
                    ),
                },
            )
            response.raise_for_status()
    except httpx.HTTPError as exc:
        # Do not log the reset URL or provider response body, which may contain sensitive data.
        logger.error("Password reset email delivery failed (%s).", type(exc).__name__)


async def reset_user_password(
    db: AsyncSession, token: str, new_password: str
) -> bool:
    """Consume a valid reset token and replace the account's password hash."""
    result = await db.execute(
        select(PasswordResetToken)
        .where(PasswordResetToken.token_hash == _hash_reset_token(token))
        .with_for_update()
    )
    reset_record = result.scalar_one_or_none()
    if reset_record is None or reset_record.used_at is not None:
        return False

    now = datetime.now(timezone.utc)
    expires_at = reset_record.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= now:
        return False

    user = await get_user_by_id(db, reset_record.user_id)
    if user is None:
        return False

    user.hashed_password = hash_password(new_password)
    user.auth_version += 1
    reset_record.used_at = now
    # Revoke any other links for this account; the consumed token remains for auditability.
    await db.execute(
        delete(PasswordResetToken).where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.id != reset_record.id,
        )
    )
    return True
