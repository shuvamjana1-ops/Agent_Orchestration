"""Structured JSON logging with automatic secret redaction."""

from __future__ import annotations

import json
import logging
import sys
from datetime import datetime, timezone
from typing import Any

from app.core.security import sanitize_mapping


class RedactingJsonFormatter(logging.Formatter):
    """Emit structured JSON log records without leaking credentials or raw sensitive prompts."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        for attr in ("run_id", "thread_id", "owner_id", "event_type", "node", "correlation_id"):
            val = getattr(record, attr, None)
            if val is not None:
                payload[attr] = val
        extra_data = getattr(record, "safe_extra", None)
        if isinstance(extra_data, dict):
            payload["details"] = sanitize_mapping(extra_data)
        if record.exc_info:
            payload["error_type"] = record.exc_info[0].__name__ if record.exc_info[0] else "Exception"
        return json.dumps(sanitize_mapping(payload), default=str)


def configure_logging(level: str = "INFO") -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(RedactingJsonFormatter())
    root = logging.getLogger()
    root.handlers.clear()
    root.addHandler(handler)
    root.setLevel(getattr(logging, level.upper(), logging.INFO))
