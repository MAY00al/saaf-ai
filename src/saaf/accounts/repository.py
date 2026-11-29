"""SQLite accounts. Passwords use scrypt; bearer tokens are stored only as SHA-256 hashes."""

import hashlib
import hmac
import secrets
import sqlite3
import time
from contextlib import closing
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from saaf.farms import FarmRepository

from .models import Role, User

TOKEN_DAYS = 30
MAX_FAILURES = 5
LOCK_SECONDS = 300
_SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    user_id TEXT NOT NULL PRIMARY KEY,
    name TEXT NOT NULL,
    identifier TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL CHECK (role IN ('farmer', 'collector')),
    organization TEXT,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_tokens (
    token_hash TEXT NOT NULL PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS farm_owners (
    farm_id TEXT NOT NULL PRIMARY KEY REFERENCES farms(farm_id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(user_id)
);
CREATE INDEX IF NOT EXISTS farm_owners_user_idx ON farm_owners(user_id);
"""
_SCRYPT = {"n": 2**14, "r": 8, "p": 1}


class AccountExists(ValueError):
    """The login identifier is already registered."""


class Locked(Exception):
    """Too many failed sign-ins for this identifier."""


def normalize_identifier(value: str) -> str:
    return "".join(value.split()).lower()


def _hash(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, **_SCRYPT)
    return f"scrypt${salt.hex()}${digest.hex()}"


def _verify(password: str, stored: str) -> bool:
    try:
        _, salt, digest = stored.split("$")
        candidate = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), **_SCRYPT)
    except ValueError:
        return False
    return hmac.compare_digest(candidate.hex(), digest)


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _user(row: sqlite3.Row) -> User:
    return User(**{key: row[key] for key in User.model_fields})


class AccountRepository:
    def __init__(self, farms: FarmRepository) -> None:
        self.path = farms.path
        self._failures: dict[str, tuple[int, float]] = {}
        self._dummy = _hash("not-a-real-password")
        with closing(self._connect()) as connection:
            connection.executescript(_SCHEMA)

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.path)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        return connection

    def register(self, *, name: str, identifier: str, password: str, role: Role,
                 organization: str | None = None) -> User:
        user_id = f"USR-{uuid4().hex.upper()}"
        created = datetime.now(timezone.utc).isoformat()
        try:
            with closing(self._connect()) as connection, connection:
                connection.execute(
                    "INSERT INTO users VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (user_id, name, normalize_identifier(identifier), role, organization, _hash(password), created),
                )
        except sqlite3.IntegrityError:
            raise AccountExists(identifier) from None
        return self.get(user_id)

    def get(self, user_id: str) -> User | None:
        with closing(self._connect()) as connection:
            row = connection.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
        return _user(row) if row else None

    def authenticate(self, identifier: str, password: str) -> User | None:
        key = normalize_identifier(identifier)
        count, until = self._failures.get(key, (0, 0.0))
        if count >= MAX_FAILURES and time.monotonic() < until:
            raise Locked
        with closing(self._connect()) as connection:
            row = connection.execute("SELECT * FROM users WHERE identifier = ?", (key,)).fetchone()
        ok = _verify(password, row["password_hash"] if row else self._dummy)
        if row is None or not ok:
            self._failures[key] = (count + 1, time.monotonic() + LOCK_SECONDS)
            return None
        self._failures.pop(key, None)
        return _user(row)

    def issue_token(self, user_id: str) -> str:
        token = secrets.token_urlsafe(32)
        expires = (datetime.now(timezone.utc) + timedelta(days=TOKEN_DAYS)).isoformat()
        with closing(self._connect()) as connection, connection:
            connection.execute("INSERT INTO auth_tokens VALUES (?, ?, ?)", (_token_hash(token), user_id, expires))
        return token

    def user_for_token(self, token: str) -> User | None:
        with closing(self._connect()) as connection:
            row = connection.execute(
                """SELECT u.*, t.expires_at FROM auth_tokens t JOIN users u ON u.user_id = t.user_id
                   WHERE t.token_hash = ?""", (_token_hash(token),),
            ).fetchone()
        if row is None or datetime.fromisoformat(row["expires_at"]) < datetime.now(timezone.utc):
            return None
        return _user(row)

    def revoke(self, token: str) -> None:
        with closing(self._connect()) as connection, connection:
            connection.execute("DELETE FROM auth_tokens WHERE token_hash = ?", (_token_hash(token),))

    def set_owner(self, farm_id: str, user_id: str) -> None:
        with closing(self._connect()) as connection, connection:
            connection.execute("INSERT INTO farm_owners VALUES (?, ?)", (farm_id, user_id))

    def owner_of(self, farm_id: str) -> str | None:
        with closing(self._connect()) as connection:
            row = connection.execute("SELECT user_id FROM farm_owners WHERE farm_id = ?", (farm_id,)).fetchone()
        return row["user_id"] if row else None

    def farm_ids_of(self, user_id: str) -> list[str]:
        with closing(self._connect()) as connection:
            rows = connection.execute(
                "SELECT farm_id FROM farm_owners WHERE user_id = ? ORDER BY farm_id", (user_id,)
            ).fetchall()
        return [row["farm_id"] for row in rows]
