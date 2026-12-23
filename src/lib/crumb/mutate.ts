import { BOARD_SPECS } from "./board.ts";
import { getPart } from "./catalog.ts";
import { holeId, isBoardHole, parseHole } from "./holes.ts";
import { nextId } from "./ids.ts";
import type { BoardSize, PlacedLeaded, PlacedPart, Project, Wire } from "./types.ts";

export function setBoard(project: Project, board: BoardSize): Project {
  return { ...project, board };
}

export function placeDip(project: Project, defId: string, anchor: string, id?: string): Project {
  const pid =
    id ??
    nextId(
      project.parts.map((p) => p.id),
      "u",
    );
  const part: PlacedPart = { kind: "dip", id: pid, def: defId, anchor };
  return { ...project, parts: [...project.parts.filter((p) => p.id !== pid), part] };
}

export function placeLeaded(
  project: Project,
  defId: string,
  from: string,
  to: string,
  value?: string,
  id?: string,
  mid?: string,
  legs?: string[],
): Project {
  const pid =
    id ??
    nextId(
      project.parts.map((p) => p.id),
      prefixFor(defId),
    );
  const part: PlacedLeaded = { kind: "leaded", id: pid, def: defId, from, to, value };
  if (mid) part.mid = mid;
  if (legs?.length) part.legs = legs;
  return { ...project, parts: [...project.parts.filter((p) => p.id !== pid), part] };
}

export function placeLeadedHoles(
  project: Project,
  defId: string,
  holes: string[],
  value?: string,
  id?: string,
): Project {
  const from = holes[0];
  const to = holes[holes.length - 1];
  const mid = holes.length >= 3 ? holes[1] : undefined;
  const legs = holes.length >= 4 ? holes.slice(2, -1) : undefined;
  return placeLeaded(project, defId, from, to, value, id, mid, legs);
}

export function placeModule(project: Project, defId: string, slot: 0 | 1, offsetRow: number, id?: string): Project {
  const pid =
    id ??
    nextId(
      project.parts.map((p) => p.id),
      "m",
    );
  const part: PlacedPart = { kind: "module", id: pid, def: defId, slot, offsetRow };
  return { ...project, parts: [...project.parts.filter((p) => p.id !== pid), part] };
}

export function updatePart(project: Project, id: string, patch: Partial<PlacedPart>): Project {
  return {
    ...project,
    parts: project.parts.map((part) => (part.id === id ? ({ ...part, ...patch } as PlacedPart) : part)),
  };
}

export function shiftHole(hole: string, dRow: number): string {
  const parsed = parseHole(hole);
  if (!parsed || !isBoardHole(parsed)) return hole;
  return holeId({ ...parsed, row: Math.max(1, parsed.row + dRow) });
}

export function movePart(project: Project, id: string, dRow: number): Project {
  if (!dRow) return project;
  return {
    ...project,
    parts: project.parts.map((part) => {
      if (part.id !== id) return part;
      if (part.kind === "dip") return { ...part, anchor: shiftHole(part.anchor, dRow) };
      if (part.kind === "leaded") {
        return {
          ...part,
          from: shiftHole(part.from, dRow),
          to: shiftHole(part.to, dRow),
          mid: part.mid ? shiftHole(part.mid, dRow) : undefined,
          legs: part.legs?.map((h) => shiftHole(h, dRow)),
        };
      }
      return { ...part, offsetRow: Math.max(1, part.offsetRow + dRow) };
    }),
  };
}

export function removePart(project: Project, id: string): Project {
  return { ...project, parts: project.parts.filter((p) => p.id !== id) };
}

export function addWire(project: Project, from: string, to: string, color: string, id?: string): Project {
  const wid =
    id ??
    nextId(
      project.wires.map((w) => w.id),
      "w",
    );
  const wire: Wire = { id: wid, from, to, color };
  return { ...project, wires: [...project.wires.filter((w) => w.id !== wid), wire] };
}

export function removeWire(project: Project, id: string): Project {
  return { ...project, wires: project.wires.filter((w) => w.id !== id) };
}

export function leadHoles(part: PlacedLeaded): string[] {
  const holes = [part.from];
  if (part.mid) holes.push(part.mid);
  if (part.legs) holes.push(...part.legs);
  holes.push(part.to);
  return holes;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function checkPart(raw: unknown, seen: Set<string>): void {
  if (!isRecord(raw)) throw new Error("Not a Crumb file");
  const { id, def, kind } = raw;
  if (typeof id !== "string" || !id || typeof def !== "string" || !def) throw new Error("Not a Crumb file");
  if (seen.has(id)) throw new Error(`Duplicate part id "${id}"`);
  seen.add(id);
  if (kind === "dip") {
    if (typeof raw.anchor !== "string") throw new Error(`Part ${id} is missing its pin 1 hole`);
    return;
  }
  if (kind === "leaded") {
    if (typeof raw.from !== "string" || typeof raw.to !== "string") {
      throw new Error(`Part ${id} needs from and to holes`);
    }
    if (raw.mid !== undefined && typeof raw.mid !== "string") throw new Error(`Part ${id} has an invalid mid hole`);
    if (
      raw.legs !== undefined &&
      (!Array.isArray(raw.legs) || raw.legs.some((hole: unknown) => typeof hole !== "string"))
    ) {
      throw new Error(`Part ${id} has invalid extra leads`);
    }
    if (raw.value !== undefined && typeof raw.value !== "string") throw new Error(`Part ${id} has an invalid value`);
    return;
  }
  if (kind === "module") {
    if ((raw.slot !== 0 && raw.slot !== 1) || typeof raw.offsetRow !== "number" || !Number.isFinite(raw.offsetRow)) {
      throw new Error(`Part ${id} needs a side and a row`);
    }
    return;
  }
  throw new Error(`Part ${id} has an unknown kind`);
}

function checkWire(raw: unknown, seen: Set<string>): void {
  if (!isRecord(raw)) throw new Error("Not a Crumb file");
  const { id, from, to, color } = raw;
  if (typeof id !== "string" || !id) throw new Error("Not a Crumb file");
  if (seen.has(id)) throw new Error(`Duplicate wire id "${id}"`);
  seen.add(id);
  if (typeof from !== "string" || !from || typeof to !== "string" || !to || typeof color !== "string") {
    throw new Error(`Wire ${id} needs from, to, and a color`);
  }
}

export function parseProject(raw: unknown): Project {
  if (!isRecord(raw)) throw new Error("Not a Crumb file");
  const doc = raw as Record<string, unknown>;
  if (doc.version !== 1 || !Array.isArray(doc.parts) || !Array.isArray(doc.wires)) {
    throw new Error("Not a Crumb file");
  }
  if (!doc.board) throw new Error("Missing board size");
  if (typeof doc.board !== "string" || !Object.prototype.hasOwnProperty.call(BOARD_SPECS, doc.board)) {
    throw new Error(`Unknown board size "${String(doc.board)}"`);
  }
  if (typeof doc.name !== "string") throw new Error("Missing project name");

  const partIds = new Set<string>();
  for (const part of doc.parts) checkPart(part, partIds);
  const wireIds = new Set<string>();
  for (const wire of doc.wires) checkWire(wire, wireIds);

  return raw as Project;
}

function prefixFor(defId: string): string {
  const def = getPart(defId);
  if (def?.class === "led") return "d";
  if (def?.class === "sensor") return "s";
  if (defId.includes("cap") || defId === "electrolytic") return "c";
  if (defId === "resistor") return "r";
  return "p";
}
