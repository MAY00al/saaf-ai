"""Persist pickup requests in the same SQLite database as the farms."""

import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from uuid import uuid4

from saaf.farms import FarmRepository

from .models import CollectionRequest, PickupDraft

_COLUMNS = """request_id TEXT NOT NULL PRIMARY KEY,
    farm_id TEXT NOT NULL REFERENCES farms(farm_id),
    requested_quantity_kg INTEGER NOT NULL CHECK (requested_quantity_kg > 0),
    pickup_date TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('confirmed', 'accepted', 'collected', 'cancelled')),
    created_at TEXT NOT NULL,
    simulated INTEGER NOT NULL CHECK (simulated IN (0, 1)),
    collector_id TEXT,
    accepted_at TEXT,
    collected_at TEXT,
    collected_weight_kg INTEGER CHECK (collected_weight_kg IS NULL OR collected_weight_kg > 0)"""
_SCHEMA = f"""
CREATE TABLE IF NOT EXISTS collection_requests ({_COLUMNS});
CREATE UNIQUE INDEX IF NOT EXISTS collection_pickup_idx
ON collection_requests(farm_id, pickup_date, requested_quantity_kg);
CREATE INDEX IF NOT EXISTS collection_farm_idx ON collection_requests(farm_id);
"""
_OLD = ("request_id, farm_id, requested_quantity_kg, pickup_date, status, created_at, simulated")
_SELECT = """SELECT r.*, f.simulated AS farm_simulated FROM collection_requests r
             JOIN farms f ON r.farm_id = f.farm_id"""


class CollectionStateError(ValueError):
    """The request is not in a state that allows this transition."""


def _migrate_legacy(connection: sqlite3.Connection) -> None:
    """Rebuild a pre-MVP table whose CHECKs only allowed confirmed/cancelled simulated rows."""
    row = connection.execute(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'collection_requests'"
    ).fetchone()
    if row is None or "collector_id" in row[0]:
        return
    connection.execute("PRAGMA foreign_keys = OFF")
    try:
        connection.executescript(
            f"BEGIN; CREATE TABLE collection_requests_new ({_COLUMNS});"
            f"INSERT INTO collection_requests_new ({_OLD}) SELECT {_OLD} FROM collection_requests;"
            "DROP TABLE collection_requests;"
            "ALTER TABLE collection_requests_new RENAME TO collection_requests; COMMIT;"
        )
    finally:
        connection.execute("PRAGMA foreign_keys = ON")


def _request(row: sqlite3.Row) -> CollectionRequest:
    data = dict(row)
    data["simulated"] = bool(data.pop("farm_simulated"))
    return CollectionRequest.model_validate(data)


class CollectionRepository:
    def __init__(self, farms: FarmRepository) -> None:
        self.path = farms.path
        with closing(self._connect()) as connection:
            _migrate_legacy(connection)
            connection.executescript(_SCHEMA)

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.path)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        return connection

    def confirm(self, draft: PickupDraft, created_at: datetime) -> CollectionRequest:
        """Atomically insert or return the matching request, even after cancellation."""
        draft = PickupDraft.model_validate(draft.model_dump())
        key = (draft.farm_id, draft.requested_quantity_kg, draft.pickup_date.isoformat())
        with closing(self._connect()) as connection, connection:
            connection.execute(
                f"""INSERT INTO collection_requests ({_OLD})
                    SELECT ?, f.farm_id, ?, ?, 'confirmed', ?, f.simulated FROM farms f WHERE f.farm_id = ?
                    ON CONFLICT DO NOTHING""",
                (f"COL-{uuid4().hex.upper()}", key[1], key[2], created_at.isoformat(), key[0]),
            )
            row = connection.execute(
                _SELECT + """ WHERE r.farm_id = ? AND r.requested_quantity_kg = ? AND r.pickup_date = ?""", key,
            ).fetchone()
            return _request(row)

    def get(self, request_id: str, *, farm_id: str | None = None) -> CollectionRequest | None:
        with closing(self._connect()) as connection:
            row = connection.execute(
                _SELECT + " WHERE r.request_id = ? AND (? IS NULL OR r.farm_id = ?)",
                (request_id, farm_id, farm_id),
            ).fetchone()
        return _request(row) if row is not None else None

    def list(self, *, farm_id: str | None = None, region: str | None = None,
             status: str | None = None) -> list[CollectionRequest]:
        with closing(self._connect()) as connection:
            rows = connection.execute(
                _SELECT + """ WHERE (? IS NULL OR r.farm_id = ?) AND (? IS NULL OR f.region = ?)
                   AND (? IS NULL OR r.status = ?)
                   ORDER BY r.created_at, r.request_id""",
                (farm_id, farm_id, region, region, status, status),
            ).fetchall()
        return [_request(row) for row in rows]

    def cancel(self, request_id: str, *, farm_id: str) -> CollectionRequest | None:
        current = self.get(request_id, farm_id=farm_id)
        if current is not None and current.status == "collected":
            raise CollectionStateError("collected requests cannot be cancelled")
        with closing(self._connect()) as connection, connection:
            connection.execute(
                "UPDATE collection_requests SET status = 'cancelled' WHERE request_id = ? AND farm_id = ?",
                (request_id, farm_id),
            )
        return self.get(request_id, farm_id=farm_id)

    def accept(self, request_id: str, collector_id: str) -> CollectionRequest | None:
        """Claim an open request. Only one collector can win; the update is atomic."""
        with closing(self._connect()) as connection, connection:
            changed = connection.execute(
                """UPDATE collection_requests SET status = 'accepted', collector_id = ?, accepted_at = ?
                   WHERE request_id = ? AND status = 'confirmed'""",
                (collector_id, datetime.now(timezone.utc).isoformat(), request_id),
            ).rowcount
        current = self.get(request_id)
        if current is not None and not changed:
            raise CollectionStateError("request is not open")
        return current

    def complete(self, request_id: str, collector_id: str, weight_kg: int) -> CollectionRequest | None:
        """Record the weighed quantity. Only the accepting collector may do this."""
        with closing(self._connect()) as connection, connection:
            changed = connection.execute(
                """UPDATE collection_requests SET status = 'collected', collected_at = ?, collected_weight_kg = ?
                   WHERE request_id = ? AND status = 'accepted' AND collector_id = ?""",
                (datetime.now(timezone.utc).isoformat(), weight_kg, request_id, collector_id),
            ).rowcount
        current = self.get(request_id)
        if current is not None and not changed:
            raise CollectionStateError("request is not accepted by this collector")
        return current
