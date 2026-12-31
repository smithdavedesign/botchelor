/**
 * Writes the SDKs' tool types (sdk/typescript/src/tools.ts and sdk/python/botchelor/tools.py) from the MCP server's own
 * tool list, so neither SDK can drift from the server: tests/sdk.test.ts fails when a committed file differs from this,
 * and `npm run sdk:types` rewrites both. Agent World phase 5: TypeScript 2026-11-27, Python 2026-12-31.
 */
type Schema = {
  type?: string | string[];
  enum?: readonly unknown[];
  const?: unknown;
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: readonly string[];
  description?: string;
  oneOf?: Schema[];
  anyOf?: Schema[];
};

type ToolDef = { name: string; title?: string; description?: string; inputSchema?: Schema };

const ident = (k: string) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k));
const doc = (s: string | undefined, pad: string) => (s ? `${pad}/** ${s.replace(/\*\//g, "* /").replace(/\s+/g, " ").trim()} */\n` : "");

export function tsType(s: Schema | undefined, pad = ""): string {
  if (!s) return "unknown";

  if (s.const !== undefined) return JSON.stringify(s.const);

  if (s.enum?.length) return s.enum.map((v) => JSON.stringify(v)).join(" | ");
  const alts = s.oneOf ?? s.anyOf;

  if (alts?.length) return [...new Set(alts.map((a) => tsType(a, pad)))].join(" | ");
  const types = Array.isArray(s.type) ? s.type : s.type ? [s.type] : [];

  if (types.length > 1) return [...new Set(types.map((t) => tsType({ ...s, type: t }, pad)))].join(" | ");

  switch (types[0]) {
    case "string":
      return "string";
    case "integer":
    case "number":
      return "number";
    case "boolean":
      return "boolean";
    case "null":
      return "null";
    case "array": {
      const inner = tsType(s.items, pad);

      return /[|&]/.test(inner) ? `(${inner})[]` : `${inner}[]`;
    }

    case "object":
      return s.properties && Object.keys(s.properties).length ? objectType(s, pad) : "Record<string, unknown>";
    default:
      return "unknown";
  }
}

function objectType(s: Schema, pad: string): string {
  const req = new Set(s.required ?? []);
  const inner = `${pad}  `;
  const lines = Object.entries(s.properties ?? {}).map(([k, v]) => `${doc(v.description, inner)}${inner}${ident(k)}${req.has(k) ? "" : "?"}: ${tsType(v, inner)};`);

  return `{\n${lines.join("\n")}\n${pad}}`;
}

export function sdkToolsSource(tools: readonly ToolDef[], version: string, errorCodes: readonly string[], retryAdvice: readonly string[]): string {
  const sorted = [...tools].sort((a, b) => a.name.localeCompare(b.name));
  const args = sorted.map((t) => `${doc(`${t.title ? `${t.title}. ` : ""}${t.description ?? ""}`, "  ")}  ${ident(t.name)}: ${tsType(t.inputSchema ?? { type: "object" }, "  ")};`);

  return [
    "// Generated from the Botchelor MCP server's tool list (lib/mcp/sdk-gen.ts). Do not edit: run `npm run sdk:types`.",
    `// Server version ${version}.`,
    "",
    `export const SERVER_VERSION = ${JSON.stringify(version)};`,
    "",
    `export const TOOL_NAMES = [\n${sorted.map((t) => `  ${JSON.stringify(t.name)},`).join("\n")}\n] as const;`,
    "export type ToolName = (typeof TOOL_NAMES)[number];",
    "",
    "/** Each tool's arguments, from its input schema. agent_id is filled in by the client once it knows yours. */",
    `export type ToolArgs = {\n${args.join("\n")}\n};`,
    "",
    "/** Every code a tool's error can carry (the botchelor://errors resource says what each means). A code that isn't here is a tool's own name for a refusal: treat it as refused. */",
    `export const ERROR_CODES = [\n${errorCodes.map((c) => `  ${JSON.stringify(c)},`).join("\n")}\n] as const;`,
    "export type ErrorCode = (typeof ERROR_CODES)[number];",
    "",
    "/** What sending the call again would do: an error's retry. */",
    `export type RetryAdvice = ${retryAdvice.map((r) => JSON.stringify(r)).join(" | ")};`,
    "",
  ].join("\n");
}

/* ---------------------------------------------- the Python SDK ---------------------------------------------- */

const PY_KEYWORDS = new Set(
  "False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield".split(" "),
);

/** The client's own methods (sdk/python/botchelor/client.py): a tool named like one gets a trailing underscore. */
const PY_CLIENT_METHODS = new Set(["call", "initialize", "list_tools"]);
const pascal = (s: string) => s.split(/[^A-Za-z0-9]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join("");
const pyLiteral = (v: unknown): string => (v === true ? "True" : v === false ? "False" : v === null ? "None" : JSON.stringify(v));
const pyComment = (s: string | undefined, pad: string) => (s ? `${pad}# ${s.replace(/\s+/g, " ").trim()}\n` : "");

const pyUnion = (parts: string[]): string => {
  const uniq = [...new Set(parts)];

  return uniq.length === 1 ? uniq[0] : `Union[${uniq.join(", ")}]`;
};

/**
 * A schema as a Python type. An object with properties becomes a TypedDict of its own, written into `decls` under
 * `name` (functional syntax, so a key like "with" or "from" needs no renaming); the type is then that name.
 */
export function pyType(s: Schema | undefined, name: string, decls: string[]): string {
  if (!s) return "Any";

  if (s.const !== undefined) return `Literal[${pyLiteral(s.const)}]`;

  if (s.enum?.length) return `Literal[${s.enum.map(pyLiteral).join(", ")}]`;
  const alts = s.oneOf ?? s.anyOf;

  if (alts?.length) return pyUnion(alts.map((a, i) => pyType(a, `${name}Option${i + 1}`, decls)));
  const types = Array.isArray(s.type) ? s.type : s.type ? [s.type] : [];

  if (types.length > 1) return pyUnion(types.map((t) => pyType({ ...s, type: t }, name, decls)));

  switch (types[0]) {
    case "string":
      return "str";
    case "integer":
      return "int";
    case "number":
      return "float";
    case "boolean":
      return "bool";
    case "null":
      return "None";
    case "array":
      return `List[${pyType(s.items, `${name}Item`, decls)}]`;
    case "object": {
      if (!s.properties || !Object.keys(s.properties).length) return "Dict[str, Any]";
      const req = new Set(s.required ?? []);

      const fields = Object.entries(s.properties).map(
        ([k, v]) => `${pyComment(v.description, "        ")}        ${JSON.stringify(k)}: ${req.has(k) ? "Required" : "NotRequired"}[${pyType(v, `${name}${pascal(k)}`, decls)}],`,
      );

      decls.push(`${name} = TypedDict(\n    ${JSON.stringify(name)},\n    {\n${fields.join("\n")}\n    },\n)`);

      return name;
    }

    default:
      return "Any";
  }
}

/** A docstring's text: one line, and nothing that would end the string early. */
const pyDoc = (s: string) => s.replace(/\s+/g, " ").replace(/\\/g, "\\\\").replace(/"""/g, "'''").trim().replace(/"$/, '".');

/** sdk/python/botchelor/tools.py: every tool's name, its arguments as a TypedDict, and a method that calls it. */
export function pythonToolsSource(tools: readonly ToolDef[], version: string, errorCodes: readonly string[], retryAdvice: readonly string[]): string {
  const sorted = [...tools].sort((a, b) => a.name.localeCompare(b.name));
  const decls: string[] = [];

  const methods = sorted.map((t) => {
    const schema = t.inputSchema ?? { type: "object" };
    const hasFields = Boolean(schema.properties && Object.keys(schema.properties).length);
    const argsType = hasFields ? pyType(schema, `${pascal(t.name)}Args`, decls) : "Mapping[str, Any]";
    const optional = !schema.required?.length;
    const method = PY_KEYWORDS.has(t.name) || PY_CLIENT_METHODS.has(t.name) ? `${t.name}_` : t.name;

    return [
      `    def ${method}(self, args: ${optional ? `Optional[${argsType}] = None` : argsType}) -> ToolResult:`,
      `        """${pyDoc(`${t.title ? `${t.title}. ` : ""}${t.description ?? ""}`)}"""`,
      `        return self.call(${JSON.stringify(t.name)}, args)`,
    ].join("\n");
  });

  return [
    "# Generated from the Botchelor MCP server's tool list (lib/mcp/sdk-gen.ts). Do not edit: run `npm run sdk:types`.",
    `# Server version ${version}.`,
    "# fmt: off",
    "# ruff: noqa",
    "",
    "from __future__ import annotations",
    "",
    "from typing import Any, Dict, List, Literal, Mapping, NotRequired, Optional, Required, Tuple, TypedDict, Union",
    "",
    "from ._types import ToolResult",
    "",
    `SERVER_VERSION = ${JSON.stringify(version)}`,
    "",
    `TOOL_NAMES: Tuple[str, ...] = (\n${sorted.map((t) => `    ${JSON.stringify(t.name)},`).join("\n")}\n)`,
    "",
    `ToolName = Literal[\n${sorted.map((t) => `    ${JSON.stringify(t.name)},`).join("\n")}\n]`,
    "",
    "# Every code a tool's error can carry (the botchelor://errors resource says what each means). A code that isn't here is a",
    "# tool's own name for a refusal: treat it as refused.",
    `ERROR_CODES: Tuple[str, ...] = (\n${errorCodes.map((c) => `    ${JSON.stringify(c)},`).join("\n")}\n)`,
    "",
    `ErrorCode = Literal[\n${errorCodes.map((c) => `    ${JSON.stringify(c)},`).join("\n")}\n]`,
    "",
    "# What sending the call again would do: an error's retry.",
    `RetryAdvice = Literal[${retryAdvice.map((r) => JSON.stringify(r)).join(", ")}]`,
    "",
    "# Each tool's arguments, from its input schema. agent_id is filled in by the client once it knows yours.",
    "",
    decls.join("\n\n"),
    "",
    "",
    "class ToolMethods:",
    '    """One method per tool, each taking that tool\'s arguments as a dict. BotchelorClient (client.py) supplies call."""',
    "",
    "    def call(self, name: ToolName, args: Optional[Mapping[str, Any]] = None) -> ToolResult:",
    "        raise NotImplementedError",
    "",
    methods.join("\n\n"),
    "",
  ].join("\n");
}
