import assert from "node:assert/strict";
import { test } from "node:test";
import { EXAMPLE_555 } from "./examples.ts";
import { DIMMED, focusedHoles, holeOpacity, itemOpacity, selectableIds } from "./focus.ts";
import { EMPTY_PROJECT } from "./examples.ts";
import { addWire, placeModule } from "./mutate.ts";

test("dims every other selectable item", () => {
  const ids = selectableIds(EXAMPLE_555);
  assert.equal(itemOpacity(null, "u1", ids), 1);
  assert.equal(itemOpacity("u1", "u1", ids), 1);
  assert.equal(itemOpacity("u1", "r1", ids), DIMMED);
  assert.equal(itemOpacity("10-e", "u1", ids), 1);
});

test("focused holes cover the 555 chip pins", () => {
  const holes = focusedHoles(EXAMPLE_555, "u1");
  assert.ok(holes);
  assert.ok(holes.has("10-e"));
  assert.ok(holes.has("10-f"));
  const led = focusedHoles(EXAMPLE_555, "d1");
  assert.ok(led && led.size >= 2);
});

test("dims holes that are not on the selection", () => {
  const holes = focusedHoles(EXAMPLE_555, "u1");
  assert.equal(holeOpacity(null, "1-a"), 1);
  assert.equal(holeOpacity(holes, "10-e"), 1);
  assert.equal(holeOpacity(holes, "1-a"), DIMMED);
});

test("selected wire focuses the holes its pin names resolve to", () => {
  const wire = EXAMPLE_555.wires.find((w) => w.from === "u1.8");
  assert.ok(wire);
  const holes = focusedHoles(EXAMPLE_555, wire.id);
  // u1.8 is the NE555 VCC pin, seated on 10-f; LP-10 is a rail hole.
  assert.ok(holes?.has("10-f"));
  assert.ok(holes?.has("LP-10"));
  assert.equal(holeOpacity(holes ?? null, "10-f"), 1);
});

test("selected wire focuses module pads by their canonical pin id", () => {
  let project = placeModule(EMPTY_PROJECT, "uno", 1, 3, "m1");
  project = addWire(project, "m1.5V", "RP-8", "#c45c4a", "w1");
  const holes = focusedHoles(project, "w1");
  assert.ok(holes?.has("m1.5v"));
  assert.ok(holes?.has("RP-8"));
  assert.equal(holes?.has("m1.5V"), false);
});
