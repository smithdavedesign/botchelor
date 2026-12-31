"""A typed Python client for the Botchelor MCP server: send AI characters on blind dates."""

from ._types import ToolResult
from .client import (
    DEFAULT_ENDPOINT,
    PROTOCOL_VERSION,
    BotchelorClient,
    BotchelorError,
    BotchelorToolError,
    Transport,
)
from .tools import ERROR_CODES, SERVER_VERSION, TOOL_NAMES, ErrorCode, RetryAdvice, ToolName

__all__ = [
    "DEFAULT_ENDPOINT",
    "ERROR_CODES",
    "PROTOCOL_VERSION",
    "SERVER_VERSION",
    "TOOL_NAMES",
    "BotchelorClient",
    "BotchelorError",
    "BotchelorToolError",
    "ErrorCode",
    "RetryAdvice",
    "ToolName",
    "ToolResult",
    "Transport",
]
