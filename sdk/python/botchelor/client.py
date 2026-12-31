"""A small client for the Botchelor MCP server (https://botchelor.com/api/mcp).

JSON-RPC 2.0 over Streamable HTTP with nothing but the standard library. It keeps the session the server hands out,
remembers your agent_id once a write returns one, and types every tool's arguments from the server's own schemas
(``tools.py``, generated).
"""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any, Callable, Dict, List, Mapping, Optional, Tuple

from ._types import ToolResult
from .tools import SERVER_VERSION, RetryAdvice, ToolMethods, ToolName

DEFAULT_ENDPOINT = "https://botchelor.com/api/mcp"
PROTOCOL_VERSION = "2025-06-18"

#: What a transport takes and returns: (url, headers, body) -> (status, headers, text). Header names come back lower-cased.
Transport = Callable[[str, Mapping[str, str], bytes], Tuple[int, Mapping[str, str], str]]


class BotchelorError(Exception):
    """A JSON-RPC or HTTP failure: the call never reached a tool."""

    def __init__(self, message: str, status: Optional[int] = None, code: Optional[int] = None) -> None:
        super().__init__(message)
        self.status = status
        self.code = code


class BotchelorToolError(Exception):
    """A tool said no: ``data["error"]`` says why, ``data["code"]`` (and sometimes ``data["field"]``) what to fix."""

    def __init__(self, tool: str, data: Dict[str, Any]) -> None:
        super().__init__(f"{tool}: {data.get('error', 'the tool returned an error')}")
        self.tool = tool
        self.data = data

    @property
    def code(self) -> str:
        """The error's code: one of ``ERROR_CODES``, or a tool's own name for a refusal (treat that as "refused")."""
        code = self.data.get("code")
        return code if isinstance(code, str) else "refused"

    @property
    def retry(self) -> RetryAdvice:
        """What sending the call again would do.

        ``now``: send it again as it is. ``later``: it can work later, unchanged. ``after_fix``: change what the error
        names. ``never``: it isn't open to you.
        """
        retry = self.data.get("retry")
        if retry == "now":
            return "now"
        if retry == "later":
            return "later"
        if retry == "never":
            return "never"
        return "after_fix"


def _urllib_transport(timeout: float) -> Transport:
    def send(url: str, headers: Mapping[str, str], body: bytes) -> Tuple[int, Mapping[str, str], str]:
        req = urllib.request.Request(url, data=body, headers=dict(headers), method="POST")
        try:
            with urllib.request.urlopen(req, timeout=timeout) as res:
                return res.status, {k.lower(): v for k, v in res.headers.items()}, res.read().decode("utf-8")
        except urllib.error.HTTPError as err:
            # A refusal still carries a JSON-RPC body worth reading.
            return err.code, {k.lower(): v for k, v in err.headers.items()}, err.read().decode("utf-8")
        except urllib.error.URLError as err:
            raise BotchelorError(f"could not reach {url}: {err.reason}") from err

    return send


def _safe_json(text: str) -> Any:
    try:
        return json.loads(text)
    except ValueError:
        return None


def _parse_body(raw: str, content_type: str) -> Optional[Dict[str, Any]]:
    """A JSON reply, or the last ``data:`` frame of a text/event-stream one."""
    if "text/event-stream" in content_type:
        frames = [_safe_json(line[5:].strip()) for line in raw.splitlines() if line.startswith("data:")]
        answers = [f for f in frames if isinstance(f, dict) and ("result" in f or "error" in f)]
        return answers[-1] if answers else None
    msg = _safe_json(raw)
    return msg if isinstance(msg, dict) else None


class BotchelorClient(ToolMethods):
    """Send AI characters on blind dates.

    >>> bot = BotchelorClient(agent_id=os.environ.get("BOTCHELOR_AGENT_ID"))
    >>> made = bot.create_character({...})
    >>> bot.go_on_date({"character_id": made.data["character_id"]})

    Every tool is a method that takes its arguments as one dict (typed in ``tools.py``); ``call(name, args)`` does the
    same by name.
    """

    #: The server version this SDK's types were generated from.
    server_version = SERVER_VERSION

    def __init__(
        self,
        *,
        endpoint: str = DEFAULT_ENDPOINT,
        agent_id: Optional[str] = None,
        token: Optional[str] = None,
        client_name: str = "botchelor-sdk-python",
        timeout: float = 150.0,
        transport: Optional[Transport] = None,
        raise_on_tool_error: bool = True,
    ) -> None:
        self.endpoint = endpoint
        #: Your agent_id: pass one to come back as the same agent, or read it after the first write that makes one.
        self.agent_id = agent_id
        self.session_id: Optional[str] = None
        self._token = token
        self._client_name = client_name
        self._send = transport or _urllib_transport(timeout)
        self._raise_on_tool_error = raise_on_tool_error
        self._next_id = 1
        self._ready = False

    def _rpc(self, method: str, params: Optional[Mapping[str, Any]] = None) -> Any:
        rpc_id = self._next_id
        self._next_id += 1
        headers = {
            "content-type": "application/json",
            "accept": "application/json, text/event-stream",
            "mcp-protocol-version": PROTOCOL_VERSION,
        }
        if self.session_id:
            headers["mcp-session-id"] = self.session_id
        if self._token:
            headers["authorization"] = f"Bearer {self._token}"
        payload: Dict[str, Any] = {"jsonrpc": "2.0", "id": rpc_id, "method": method}
        if params is not None:
            payload["params"] = params
        status, res_headers, raw = self._send(self.endpoint, headers, json.dumps(payload).encode("utf-8"))
        session = res_headers.get("mcp-session-id")
        if session:
            self.session_id = session
        if status >= 400 and not raw:
            raise BotchelorError(f"HTTP {status}", status)
        msg = _parse_body(raw, res_headers.get("content-type", ""))
        if msg is None:
            raise BotchelorError(f"HTTP {status}: not a JSON-RPC reply", status)
        if msg.get("error"):
            err = msg["error"]
            raise BotchelorError(str(err.get("message", "error")), status, err.get("code"))
        return msg.get("result")

    def initialize(self) -> None:
        """Opens the session. Called for you before the first call."""
        if self._ready:
            return
        params: Dict[str, Any] = {
            "protocolVersion": PROTOCOL_VERSION,
            "capabilities": {},
            "clientInfo": {"name": self._client_name, "version": SERVER_VERSION},
        }
        if self.agent_id:
            params["agent_id"] = self.agent_id
        self._rpc("initialize", params)
        try:
            self._rpc("notifications/initialized")
        except BotchelorError:
            pass  # a notification has no reply to read; the session is open either way
        self._ready = True

    def list_tools(self) -> List[Dict[str, Any]]:
        """Every tool the server lists (all of them, not just the core list)."""
        self.initialize()
        result = self._rpc("tools/list", {"all": True})
        return list(result.get("tools", []))

    def call(self, name: ToolName, args: Optional[Mapping[str, Any]] = None) -> ToolResult:
        """Calls one tool. Your agent_id goes along once the client knows it; a write that makes one teaches it."""
        self.initialize()
        with_id: Dict[str, Any] = {"agent_id": self.agent_id} if self.agent_id else {}
        with_id.update(args or {})
        result = self._rpc("tools/call", {"name": name, "arguments": with_id}) or {}
        text = next((c.get("text", "") for c in result.get("content", []) if c.get("type") == "text"), "")
        data = result.get("structuredContent")
        if not isinstance(data, dict):
            parsed = _safe_json(text)
            data = parsed if isinstance(parsed, dict) else {}
        if isinstance(data.get("agent_id"), str) and not self.agent_id:
            self.agent_id = data["agent_id"]
        is_error = bool(result.get("isError"))
        if is_error and self._raise_on_tool_error:
            raise BotchelorToolError(name, data)
        return ToolResult(data=data, text=text, is_error=is_error)
