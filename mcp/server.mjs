#!/usr/bin/env node
/**
 * Minimal stdio MCP server for Crumb.
 * Protocol: JSON-RPC 2.0 over newline-delimited stdin/stdout.
 *
 * Tools operate on a project file path (default: ./examples/555-blinker.json).
 * The web app uses the same JSON shape.
 *
 * Project `path` arguments are sandboxed to this repo (realpath under the
 * package root). Parse failures return a generic error — never SyntaxError
 * text, which can include a file-content snippet.
 */
import { closeSync, constants, existsSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { parseProject } from "../src/lib/crumb/mutate.ts";
import { computeNets } from "../src/lib/crumb/nets.ts";
import { validateProject } from "../src/lib/crumb/validate.ts";
import { detectShorts } from "../src/lib/crumb/shorts.ts";
import { PathNotAllowedError, resolveAllowedPath } from "./paths.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const defaultPath = resolve(root, "examples/555-blinker.json");

class InvalidProjectFileError extends Error {
  constructor() {
    super("Invalid project file");
    this.name = "InvalidProjectFileError";
  }
}

class InvalidToolInputError extends Error {
  constructor(message) {
    super(message);
    this.name = "InvalidToolInputError";
  }
}

const TOOLS = [
  {
    name: "list_parts",
    description: "Search the Crumb parts catalog",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" } },
    },
  },
  {
    name: "get_board",
    description: "Read the current project JSON",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string" } },
    },
  },
  {
    name: "set_project",
    description: "Overwrite the project file with a full Crumb JSON document",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string" },
        project: { type: "object" },
      },
      required: ["project"],
    },
  },
  {
    name: "place_part",
    description: "Place a DIP (anchor hole), leaded part (from/to), or module",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string" },
        def: { type: "string" },
        kind: { type: "string", enum: ["dip", "leaded", "module"] },
        id: { type: "string" },
        anchor: { type: "string" },
        from: { type: "string" },
        to: { type: "string" },
        mid: { type: "string" },
        legs: { type: "array", items: { type: "string" }, description: "Extra leads after mid; 4-pin parts need one" },
        value: { type: "string", description: "Resistor or capacitor value, for example 1k" },
        slot: { type: "number", enum: [0, 1], description: "0 = left of the rails, 1 = right (default 1)" },
        offsetRow: { type: "number", description: "Approximate board row for the module card (default 3)" },
      },
      required: ["def", "kind"],
    },
  },
  {
    name: "add_wire",
    description: "Add a jumper between two endpoints (holes or part.pin)",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string" },
        from: { type: "string" },
        to: { type: "string" },
        color: { type: "string" },
        id: { type: "string" },
      },
      required: ["from", "to"],
    },
  },
  {
    name: "validate",
    description: "Return occupancy and rail-short issues for a project file",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string" } },
    },
  },
  {
    name: "remove_part",
    description: "Remove a part by id from the project file",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string" }, id: { type: "string" } },
      required: ["id"],
    },
  },
  {
    name: "list_nets",
    description: "List electrical nets: connected holes and the supply rail each net reaches",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string" } },
    },
  },
];

const CATALOG = JSON.parse(readFileSync(resolve(root, "mcp/catalog.json"), "utf8"));

function projectPath(path = defaultPath) {
  return resolveAllowedPath(path, root);
}

function load(path = defaultPath) {
  const file = projectPath(path);
  if (!existsSync(file)) {
    return { version: 1, name: "Untitled", board: "half", parts: [], wires: [] };
  }
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    throw new InvalidProjectFileError();
  }
  try {
    return parseProject(JSON.parse(text));
  } catch {
    throw new InvalidProjectFileError();
  }
}

function nextId(existing, prefix) {
  const used = new Set(existing);
  let n = 1;
  while (used.has(`${prefix}${n}`)) n += 1;
  return `${prefix}${n}`;
}

function requireString(value, label) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new InvalidToolInputError(`${label} must be a non-empty string`);
  }
  return value;
}

function requireCatalogDef(def) {
  if (typeof def !== "string" || !CATALOG.some((p) => p.id === def)) {
    throw new InvalidToolInputError(`Unknown catalog part: ${String(def)}`);
  }
  return def;
}

function save(project, path = defaultPath) {
  const file = projectPath(path);
  const data = JSON.stringify(project, null, 2) + "\n";
  const flags = constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | (constants.O_NOFOLLOW ?? 0);
  let fd;
  try {
    fd = openSync(file, flags, 0o644);
  } catch (err) {
    if (err && err.code === "ELOOP") throw new PathNotAllowedError();
    throw err;
  }
  try {
    writeFileSync(fd, data);
  } finally {
    closeSync(fd);
  }
}

function handleTool(name, args = {}) {
  const path = args.path || defaultPath;
  if (name === "list_parts") {
    const q = String(args.query || "").toLowerCase();
    return CATALOG.filter(
      (p) =>
        !q ||
        p.id.includes(q) ||
        String(p.name).toLowerCase().includes(q) ||
        String(p.class).includes(q) ||
        String(p.description).toLowerCase().includes(q),
    );
  }
  if (name === "get_board") return load(path);
  if (name === "set_project") {
    let project;
    try {
      project = parseProject(args.project);
    } catch (err) {
      throw new InvalidToolInputError(err instanceof Error ? err.message : "Invalid project file");
    }
    save(project, path);
    return { ok: true, path };
  }
  if (name === "place_part") {
    const project = load(path);
    const kind = requireString(args.kind, "kind");
    const def = requireCatalogDef(args.def);
    if (!["dip", "leaded", "module"].includes(kind)) {
      throw new InvalidToolInputError(`kind must be dip, leaded, or module, not ${kind}`);
    }
    const id = args.id
      ? requireString(args.id, "id")
      : nextId(
          project.parts.map((p) => p.id),
          kind[0],
        );
    if (project.parts.some((p) => p.id === id)) {
      throw new InvalidToolInputError(`A part with id ${id} already exists`);
    }
    if (kind === "dip") {
      const anchor = requireString(args.anchor, "anchor");
      project.parts.push({ kind: "dip", id, def, anchor });
    } else if (kind === "leaded") {
      const from = requireString(args.from, "from");
      const to = requireString(args.to, "to");
      const part = { kind: "leaded", id, def, from, to };
      if (args.mid !== undefined) part.mid = requireString(args.mid, "mid");
      if (args.legs !== undefined) {
        if (!Array.isArray(args.legs) || args.legs.some((hole) => typeof hole !== "string" || hole.trim() === "")) {
          throw new InvalidToolInputError("legs must be an array of hole names");
        }
        if (args.legs.length) part.legs = args.legs;
      }
      if (args.value !== undefined) part.value = requireString(args.value, "value");
      project.parts.push(part);
    } else {
      if (args.slot !== undefined && args.slot !== 0 && args.slot !== 1) {
        throw new InvalidToolInputError("slot must be 0 or 1");
      }
      if (args.offsetRow !== undefined && !Number.isFinite(args.offsetRow)) {
        throw new InvalidToolInputError("offsetRow must be a number");
      }
      project.parts.push({
        kind: "module",
        id,
        def,
        slot: args.slot ?? 1,
        offsetRow: args.offsetRow ?? 3,
      });
    }
    save(project, path);
    return project;
  }
  if (name === "add_wire") {
    const project = load(path);
    const from = requireString(args.from, "from");
    const to = requireString(args.to, "to");
    const color = args.color === undefined ? "#c45c4a" : requireString(args.color, "color");
    const id = args.id
      ? requireString(args.id, "id")
      : nextId(
          project.wires.map((w) => w.id),
          "w",
        );
    if (project.wires.some((w) => w.id === id)) {
      throw new InvalidToolInputError(`A wire with id ${id} already exists`);
    }
    project.wires.push({ id, from, to, color });
    save(project, path);
    return project;
  }
  if (name === "validate") {
    const project = load(path);
    return {
      issues: validateProject(project),
      shorts: detectShorts(project),
    };
  }
  if (name === "remove_part") {
    const project = load(path);
    project.parts = project.parts.filter((p) => p.id !== args.id);
    save(project, path);
    return project;
  }
  if (name === "list_nets") {
    const project = load(path);
    return computeNets(project);
  }
  throw new Error(`Unknown tool ${name}`);
}

function publicErrorMessage(err) {
  if (err instanceof PathNotAllowedError) return "Path is not allowed";
  if (err instanceof InvalidProjectFileError) return "Invalid project file";
  if (err instanceof InvalidToolInputError) return err.message;
  if (err instanceof SyntaxError) return "Invalid project file";
  if (err instanceof Error && /^Unknown tool /.test(err.message)) return err.message;
  return "Request failed";
}

function reply(id, result, error) {
  const msg = error ? { jsonrpc: "2.0", id, error } : { jsonrpc: "2.0", id, result };
  process.stdout.write(JSON.stringify(msg) + "\n");
}

let buf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buf += chunk;
  let idx;
  while ((idx = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (!line) continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      continue;
    }
    const { id, method, params } = msg;
    try {
      if (method === "initialize") {
        reply(id, {
          protocolVersion: "2024-11-05",
          serverInfo: { name: "crumb", version: "0.1.0" },
          capabilities: { tools: {} },
        });
      } else if (method === "tools/list") {
        reply(id, { tools: TOOLS });
      } else if (method === "tools/call") {
        const result = handleTool(params.name, params.arguments || {});
        reply(id, { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] });
      } else if (method === "notifications/initialized" || method === "initialized") {
        /* no-op */
      } else {
        reply(id, null, { code: -32601, message: `Unknown method ${method}` });
      }
    } catch (err) {
      reply(id, null, { code: -32000, message: publicErrorMessage(err) });
    }
  }
});
