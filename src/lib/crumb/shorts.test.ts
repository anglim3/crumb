import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_PROJECT } from "./examples.ts";
import { addWire, placeDip, placeModule } from "./mutate.ts";
import { detectShorts } from "./shorts.ts";
import { validateProject } from "./validate.ts";

test("nano-esp32 3V3 tied to GND2 is reported as a supply short", () => {
  let project = placeDip(EMPTY_PROJECT, "nano-esp32", "1-f", "u1");
  project = addWire(project, "u1.3V3", "u1.GND2", "#c45c4a", "w1");
  const shorts = detectShorts(project);
  assert.equal(shorts.length, 1);
  assert.equal(shorts[0]!.kind, "supply-short");
  assert.deepEqual(shorts[0]!.refs, ["u1"]);
  assert.ok(validateProject(project).some((i) => i.code === "supply-short"));
});

test("micro:bit 3V output tied to GND is a supply short", () => {
  let project = placeModule(EMPTY_PROJECT, "microbit", 1, 3, "m1");
  project = addWire(project, "m1.3v", "m1.gnd", "#c45c4a", "w1");
  assert.ok(detectShorts(project).some((s) => s.kind === "supply-short" && s.refs.includes("m1")));
});

test("Pico VSYS and VBUS count as supply pins", () => {
  for (const pin of ["u1.VSYS", "u1.VBUS", "u1.3V3"]) {
    let project = placeDip(EMPTY_PROJECT, "pico", "1-e", "u1");
    project = addWire(project, pin, "u1.GND", "#c45c4a", "w1");
    assert.ok(
      detectShorts(project).some((s) => s.kind === "supply-short"),
      `${pin} tied to GND`,
    );
  }
});

test("Pico 3V3_EN tied to GND is an enable strap, not a supply short", () => {
  let project = placeDip(EMPTY_PROJECT, "pico", "1-e", "u1");
  project = addWire(project, "u1.3V3_EN", "u1.GND", "#3d6b8a", "w1");
  assert.deepEqual(detectShorts(project), []);
});
