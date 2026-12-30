import hashlib
import math
import re
import secrets
import threading
import time
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, Header, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import SessionTokenORM, UserAccountORM
from ..schemas import (
    AuthStatusSchema,
    SessionAuthResponseSchema,
    UserOutSchema,
    UserRoleType,
)
from .audit_service import record_audit

_ph = PasswordHasher(time_cost=2, memory_cost=65536, parallelism=1)
_USERNAME_PATTERN = re.compile(r"^[a-zA-Z0-9._-]{3,48}$")


class AuthError(Exception):
    """Raised on authentication failures."""


class AuthThrottledError(Exception):
    """Raised when login attempts are temporarily throttled with bounded cooldown."""

    def __init__(self, retry_after_seconds: int, message: str | None = None):
        self.retry_after_seconds = max(1, int(retry_after_seconds))
        super().__init__(
            message
            or f"Too many failed login attempts. Try again in {self.retry_after_seconds} seconds."
        )


class AuthConflictError(Exception):
    """Raised when account setup/creation conflicts with existing records."""


class AuthForbiddenError(Exception):
    """Raised when public setup is disabled in hosted deployments."""


@dataclass
class _ThrottleBucket:
    failures: int
    window_started_at: float
    blocked_until: float | None = None
    cooldown_level: int = 0
    last_touch_at: float = 0.0


class LoginThrottle:
    """Thread-safe, memory-bounded login rate limiter with automatic & success recovery."""

    def __init__(
        self,
        *,
        user_max_failures: int = 5,
        client_max_failures: int = 15,
        window_seconds: float = 300.0,
        base_cooldown_seconds: float = 30.0,
        max_cooldown_seconds: float = 120.0,
        max_user_entries: int = 256,
        max_client_entries: int = 128,
        clock: Callable[[], float] | None = None,
    ) -> None:
        self.user_max_failures = user_max_failures
        self.client_max_failures = client_max_failures
        self.window_seconds = window_seconds
        self.base_cooldown_seconds = base_cooldown_seconds
        self.max_cooldown_seconds = max_cooldown_seconds
        self.max_user_entries = max_user_entries
        self.max_client_entries = max_client_entries
        self._clock: Callable[[], float] = clock or time.monotonic
        self._lock = threading.Lock()
        self._users: OrderedDict[str, _ThrottleBucket] = OrderedDict()
        self._clients: OrderedDict[str, _ThrottleBucket] = OrderedDict()

    def set_clock(self, clock: Callable[[], float] | None) -> None:
        with self._lock:
            self._clock = clock or time.monotonic

    def reset(self) -> None:
        with self._lock:
            self._users.clear()
            self._clients.clear()

    def snapshot_counts(self) -> tuple[int, int]:
        with self._lock:
            return len(self._users), len(self._clients)

    def _prune_store(
        self, store: OrderedDict[str, _ThrottleBucket], max_entries: int, now: float
    ) -> None:
        stale_keys: list[str] = []
        for k, bucket in store.items():
            actively_blocked = bucket.blocked_until is not None and now < bucket.blocked_until
            if not actively_blocked and (now - bucket.last_touch_at) >= self.window_seconds:
                stale_keys.append(k)
        for k in stale_keys:
            store.pop(k, None)
        while len(store) > max_entries:
            store.popitem(last=False)

    def _check_bucket(
        self, store: OrderedDict[str, _ThrottleBucket], key: str, now: float
    ) -> int | None:
        if not key:
            return None
        bucket = store.get(key)
        if bucket is None:
            return None
        store.move_to_end(key)
        if bucket.blocked_until is not None:
            if now < bucket.blocked_until:
                return max(1, math.ceil(bucket.blocked_until - now))
            # Cooldown completed -> automatic recovery while retaining bounded escalation level
            bucket.blocked_until = None
            bucket.failures = 0
            bucket.window_started_at = now
        elif (now - bucket.window_started_at) >= self.window_seconds:
            store.pop(key, None)
        return None

    def _record_bucket_failure(
        self,
        store: OrderedDict[str, _ThrottleBucket],
        key: str,
        max_failures: int,
        max_entries: int,
        now: float,
    ) -> None:
        if not key:
            return
        bucket = store.get(key)
        if bucket is None or (
            bucket.blocked_until is None
            and (now - bucket.window_started_at) >= self.window_seconds
        ):
            bucket = _ThrottleBucket(failures=0, window_started_at=now, last_touch_at=now)
            store[key] = bucket
        else:
            store.move_to_end(key)

        bucket.failures += 1
        bucket.last_touch_at = now
        if bucket.failures >= max_failures:
            bucket.cooldown_level = min(4, bucket.cooldown_level + 1)
            cooldown = min(
                self.max_cooldown_seconds,
                self.base_cooldown_seconds * (2 ** (bucket.cooldown_level - 1)),
            )
            bucket.blocked_until = now + cooldown
            bucket.failures = 0
            bucket.window_started_at = now

        self._prune_store(store, max_entries, now)

    def check_blocked(self, *, username: str, client_key: str) -> int | None:
        with self._lock:
            now = self._clock()
            user_wait = self._check_bucket(self._users, username, now)
            client_wait = self._check_bucket(self._clients, client_key, now)
            if user_wait is None and client_wait is None:
                return None
            return max(user_wait or 0, client_wait or 0)

    def record_failure(self, *, username: str, client_key: str) -> None:
        with self._lock:
            now = self._clock()
            self._record_bucket_failure(
                self._users, username, self.user_max_failures, self.max_user_entries, now
            )
            self._record_bucket_failure(
                self._clients, client_key, self.client_max_failures, self.max_client_entries, now
            )

    def record_success(self, *, username: str, client_key: str) -> None:
        with self._lock:
            self._users.pop(username, None)
            if client_key and client_key in self._clients:
                bucket = self._clients[client_key]
                bucket.blocked_until = None
                bucket.failures = max(0, bucket.failures - 2)
                bucket.cooldown_level = max(0, bucket.cooldown_level - 1)
                if bucket.failures == 0 and bucket.cooldown_level == 0:
                    self._clients.pop(client_key, None)


login_throttle = LoginThrottle()


def _now_dt() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.isoformat().replace("+00:00", "Z")


def _parse_iso(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def hash_password(password: str) -> str:
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters long")
    return _ph.hash(password)


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        return _ph.verify(stored_hash, password)
    except VerifyMismatchError:
        return False
    except Exception:
        return False


def hash_session_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def normalize_username(username: str) -> str:
    cleaned = username.strip().lower()
    if not _USERNAME_PATTERN.match(cleaned):
        raise ValueError(
            "Username must be 3-48 characters using letters, numbers, dots, underscores, or hyphens"
        )
    return cleaned


def _user_to_out(user: UserAccountORM) -> UserOutSchema:
    role: UserRoleType = "operator" if user.role == "operator" else "reviewer"
    return UserOutSchema(
        id=user.id,
        username=user.username,
        displayName=user.display_name,
        role=role,
        isActive=user.is_active,
        createdAt=user.created_at,
        lastLoginAt=user.last_login_at,
    )


def get_auth_status(db: Session) -> AuthStatusSchema:
    op_count = db.scalar(
        select(func.count()).select_from(UserAccountORM).where(UserAccountORM.role == "operator")
    ) or 0
    rev_count = db.scalar(
        select(func.count()).select_from(UserAccountORM).where(UserAccountORM.role == "reviewer")
    ) or 0
    return AuthStatusSchema(
        initialized=op_count > 0,
        operatorCount=int(op_count),
        reviewerCount=int(rev_count),
        sessionTtlHours=settings.session_ttl_hours,
        publicSetupEnabled=settings.allow_public_setup,
        hostedMode=settings.is_hosted,
    )


def _issue_session(db: Session, user: UserAccountORM) -> SessionAuthResponseSchema:
    now = _now_dt()
    expires = now + timedelta(hours=settings.session_ttl_hours)
    raw_token = secrets.token_urlsafe(32)
    session_row = SessionTokenORM(
        id=f"SES-{secrets.token_hex(8).upper()}",
        user_id=user.id,
        token_hash=hash_session_token(raw_token),
        created_at=_iso(now),
        expires_at=_iso(expires),
        revoked=False,
        last_seen_at=_iso(now),
    )
    user.last_login_at = _iso(now)
    db.add(session_row)
    db.commit()
    return SessionAuthResponseSchema(
        user=_user_to_out(user),
        accessToken=raw_token,
        expiresAtIso=_iso(expires),
    )


def setup_first_operator(
    db: Session, *, username: str, display_name: str, password: str
) -> SessionAuthResponseSchema:
    if not settings.allow_public_setup:
        raise AuthForbiddenError(
            "Public first-operator registration is disabled in hosted mode; "
            "provision the initial Operator via server environment variables."
        )
    existing_count = db.scalar(select(func.count()).select_from(UserAccountORM)) or 0
    if existing_count > 0:
        raise AuthConflictError(
            "Initial operator account already exists; use login instead of setup"
        )
    norm_user = normalize_username(username)
    pw_hash = hash_password(password)
    now = _iso(_now_dt())
    user = UserAccountORM(
        id=f"USR-{secrets.token_hex(6).upper()}",
        username=norm_user,
        display_name=display_name.strip(),
        role="operator",
        password_hash=pw_hash,
        is_active=True,
        created_at=now,
        last_login_at=now,
    )
    try:
        db.add(user)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AuthConflictError(
            "Initial operator account already exists; use login instead of setup"
        ) from exc
    session_resp = _issue_session(db, user)
    record_audit(
        db,
        actor_username=user.username,
        actor_role=user.role,
        action="AUTH_SETUP",
        target_type="user_account",
        target_id=user.id,
        result="SUCCESS",
        detail="Created first-run local operator account",
    )
    return session_resp


def provision_bootstrap_operator_if_configured(db: Session) -> bool:
    """Create initial Operator idempotently from server-only env vars when no Operator exists."""
    op_count = (
        db.scalar(
            select(func.count())
            .select_from(UserAccountORM)
            .where(UserAccountORM.role == "operator")
        )
        or 0
    )
    if op_count > 0:
        return False

    raw_user = (settings.bootstrap_operator_username or "").strip()
    raw_password = settings.bootstrap_operator_password or ""
    if not raw_user or not raw_password:
        return False

    norm_user = normalize_username(raw_user)
    pw_hash = hash_password(raw_password)
    display = (settings.bootstrap_operator_display_name or "Primary Operator").strip() or "Primary Operator"
    now = _iso(_now_dt())

    user = UserAccountORM(
        id=f"USR-{secrets.token_hex(6).upper()}",
        username=norm_user,
        display_name=display,
        role="operator",
        password_hash=pw_hash,
        is_active=True,
        created_at=now,
        last_login_at=None,
    )
    try:
        db.add(user)
        db.commit()
    except IntegrityError:
        db.rollback()
        return False

    record_audit(
        db,
        actor_username=user.username,
        actor_role=user.role,
        action="AUTH_BOOTSTRAP",
        target_type="user_account",
        target_id=user.id,
        result="SUCCESS",
        detail="Provisioned initial Operator from server environment configuration",
    )
    return True


def create_user_account(
    db: Session,
    *,
    actor: UserOutSchema,
    username: str,
    display_name: str,
    role: UserRoleType,
    password: str,
) -> UserOutSchema:
    norm_user = normalize_username(username)
    dup = db.scalar(select(UserAccountORM).where(UserAccountORM.username == norm_user))
    if dup is not None:
        raise AuthConflictError(f"Username '{norm_user}' already exists")
    pw_hash = hash_password(password)
    now = _iso(_now_dt())
    user = UserAccountORM(
        id=f"USR-{secrets.token_hex(6).upper()}",
        username=norm_user,
        display_name=display_name.strip(),
        role=role,
        password_hash=pw_hash,
        is_active=True,
        created_at=now,
        last_login_at=None,
    )
    try:
        db.add(user)
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AuthConflictError(
            "Initial operator account already exists; use login instead of setup"
        ) from exc
    record_audit(
        db,
        actor_username=actor.username,
        actor_role=actor.role,
        action="USER_CREATE",
        target_type="user_account",
        target_id=user.id,
        result="SUCCESS",
        detail=f"Provisioned local {role} account '{norm_user}'",
    )
    return _user_to_out(user)


def list_users(db: Session) -> list[UserOutSchema]:
    rows = db.scalars(select(UserAccountORM).order_by(UserAccountORM.created_at)).all()
    return [_user_to_out(r) for r in rows]


def login_with_credentials(
    db: Session, *, username: str, password: str, client_key: str = "local"
) -> SessionAuthResponseSchema:
    norm_user = username.strip().lower()
    norm_client = (client_key or "local").strip()[:64]

    retry_after = login_throttle.check_blocked(username=norm_user, client_key=norm_client)
    if retry_after is not None:
        record_audit(
            db,
            actor_username=norm_user or "unknown",
            actor_role="anonymous",
            action="AUTH_THROTTLED",
            target_type="session",
            result="DENIED",
            detail=f"Login temporarily throttled (retry_after={retry_after}s)",
        )
        raise AuthThrottledError(retry_after)

    user = db.scalar(select(UserAccountORM).where(UserAccountORM.username == norm_user))
    if user is None or not user.is_active or not verify_password(password, user.password_hash):
        login_throttle.record_failure(username=norm_user, client_key=norm_client)
        record_audit(
            db,
            actor_username=norm_user or "unknown",
            actor_role="anonymous",
            action="AUTH_LOGIN",
            target_type="session",
            result="DENIED",
            detail="Invalid username or password",
        )
        raise AuthError("Invalid username or password")

    login_throttle.record_success(username=norm_user, client_key=norm_client)
    resp = _issue_session(db, user)
    record_audit(
        db,
        actor_username=user.username,
        actor_role=user.role,
        action="AUTH_LOGIN",
        target_type="session",
        result="SUCCESS",
        detail=f"Local {user.role} session started",
    )
    return resp


def revoke_token(db: Session, raw_token: str, actor: UserOutSchema | None = None) -> None:
    digest = hash_session_token(raw_token)
    row = db.scalar(select(SessionTokenORM).where(SessionTokenORM.token_hash == digest))
    if row is not None and not row.revoked:
        row.revoked = True
        db.commit()
    if actor is not None:
        record_audit(
            db,
            actor_username=actor.username,
            actor_role=actor.role,
            action="AUTH_LOGOUT",
            target_type="session",
            result="SUCCESS",
            detail="Local session revoked via logout",
        )


def _extract_bearer(authorization: str | None) -> str:
    if not authorization:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Local session authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    parts = authorization.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authorization scheme; Bearer token required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return parts[1].strip()


def require_authenticated(
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> UserOutSchema:
    raw_token = _extract_bearer(authorization)
    digest = hash_session_token(raw_token)
    session_row = db.scalar(
        select(SessionTokenORM).where(SessionTokenORM.token_hash == digest)
    )
    if session_row is None or session_row.revoked:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or revoked; please sign in again",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if _parse_iso(session_row.expires_at) <= _now_dt():
        session_row.revoked = True
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired; please sign in again",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user = db.get(UserAccountORM, session_row.user_id)
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account is inactive",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return _user_to_out(user)


def require_operator(
    current_user: UserOutSchema = Depends(require_authenticated),
    db: Session = Depends(get_db),
) -> UserOutSchema:
    if current_user.role != "operator":
        record_audit(
            db,
            actor_username=current_user.username,
            actor_role=current_user.role,
            action="ACCESS_DENIED",
            target_type="operator_action",
            result="DENIED",
            detail="Read-only Reviewer attempted Operator-only mutation",
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Read-only Reviewer role cannot modify, generate, delete, or configure system data",
        )
    return current_user
