import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_PROJECT } from "./examples.ts";
import { boardGeom, moduleCardGeom, moduleCardRows, projectGeom } from "./geometry.ts";
import { placeModule, suggestModulePlacement } from "./mutate.ts";
import { emptyLibrary } from "./library.ts";
import { useCrumb } from "./store.ts";
import type { Project } from "./types.ts";

function cardBoxes(project: Project) {
  const geom = projectGeom(project);
  return project.parts.flatMap((part) => {
    if (part.kind !== "module") return [];
    const card = moduleCardGeom(project, part, geom);
    return [{ id: part.id, slot: part.slot, top: card.y, bottom: card.y + card.h }];
  });
}

function assertNoOverlap(project: Project) {
  const boxes = cardBoxes(project);
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i]!;
      const b = boxes[j]!;
      if (a.slot !== b.slot) continue;
      const apart = a.bottom <= b.top || b.bottom <= a.top;
      assert.ok(apart, `${a.id} overlaps ${b.id}: ${JSON.stringify([a, b])}`);
    }
  }
}

test("first module goes in the right margin at the top", () => {
  assert.deepEqual(suggestModulePlacement(EMPTY_PROJECT, "uno"), { slot: 1, offsetRow: 1 });
});

test("a second module uses the free left margin instead of covering the first", () => {
  const project = placeModule(EMPTY_PROJECT, "uno", 1, 3, "m1");
  assert.deepEqual(suggestModulePlacement(project, "barrel-jack"), { slot: 0, offsetRow: 1 });
});

test("stacking stays clear of existing cards in both margins", () => {
  let project: Project = structuredClone(EMPTY_PROJECT);
  const defs = ["uno", "barrel-jack", "pico", "nema17", "pi4", "hcsr04", "mega"];
  for (const def of defs) {
    const { slot, offsetRow } = suggestModulePlacement(project, def);
    project = placeModule(project, def, slot, offsetRow);
    assertNoOverlap(project);
  }
  // Cards fill the two top corners first, then stack below what is in each margin.
  assert.deepEqual(
    project.parts.map((p) => (p.kind === "module" ? [p.def, p.slot, p.offsetRow] : null)),
    [
      ["uno", 1, 1],
      ["barrel-jack", 0, 1],
      ["pico", 0, 5],
      ["nema17", 1, 18],
      ["pi4", 1, 23],
      ["hcsr04", 0, 33],
      ["mega", 1, 34],
    ],
  );
});

test("a card stacked below a tall module renders where it was placed and grows the canvas", () => {
  let project = placeModule(EMPTY_PROJECT, "uno", 1, 1, "m1");
  project = placeModule(project, "pico", 0, 1, "m2");
  const placement = suggestModulePlacement(project, "uno");
  assert.deepEqual(placement, { slot: 1, offsetRow: 18 });
  project = placeModule(project, "uno", placement.slot, placement.offsetRow, "m3");

  const boxes = cardBoxes(project);
  const stacked = boxes.find((b) => b.id === "m3")!;
  const geom = projectGeom(project);
  assert.equal(stacked.top, geom.rowY(18) - 10, "card renders at its offsetRow instead of being clamped up");
  assert.ok(stacked.bottom > boardGeom("half").height, "stacked card extends past the board edge");
  assert.ok(stacked.bottom <= geom.height, "stacked card stays inside the canvas");
  assert.ok(geom.height > boardGeom("half").height, "canvas grew to fit the stacked card");
  assertNoOverlap(project);
  assert.ok(moduleCardRows("uno") > moduleCardRows("barrel-jack"));
});

function resetEditor() {
  useCrumb.setState({
    project: structuredClone(EMPTY_PROJECT),
    past: [],
    future: [],
    tool: "select",
    pendingDef: null,
    placeClicks: [],
    wireFrom: null,
    selected: null,
    hoverHole: null,
    highlightNet: null,
    jsonOpen: false,
    library: emptyLibrary(),
    holdLibrary: false,
  });
}

test("placing and duplicating modules from the store keeps them from overlapping", () => {
  resetEditor();
  useCrumb.getState().setPendingDef("uno");
  useCrumb.getState().clickHole("10-a");
  useCrumb.getState().setPendingDef("barrel-jack");
  useCrumb.getState().clickHole("10-a");
  let project = useCrumb.getState().project;
  assert.deepEqual(
    project.parts.map((p) => (p.kind === "module" ? [p.id, p.slot, p.offsetRow] : null)),
    [
      ["m1", 1, 1],
      ["m2", 0, 1],
    ],
  );
  assertNoOverlap(project);

  useCrumb.setState({ selected: "m2" });
  useCrumb.getState().duplicateSelected();
  project = useCrumb.getState().project;
  const copy = project.parts.find((p) => p.id === "m3");
  assert.ok(copy && copy.kind === "module");
  assert.equal(copy.slot, 0);
  assert.equal(copy.offsetRow, 5);
  assertNoOverlap(project);
});
