"""What every tool call returns. Kept apart so the generated tool methods and the client can both name it."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict


@dataclass(frozen=True)
class ToolResult:
    """A tool's answer: ``data`` as JSON, ``text`` as the server sent it."""

    data: Dict[str, Any]
    text: str
    is_error: bool
