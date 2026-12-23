import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_PROJECT } from "./examples.ts";
import { addWire, placeLeaded, placeLeadedHoles } from "./mutate.ts";
import { validateProject } from "./validate.ts";

test("flags an invalid middle lead and invalid extra legs", () => {
  const badMid = placeLeaded(EMPTY_PROJECT, "lm7805", "5-a", "7-a", undefined, "reg", "not-a-hole");
  assert.ok(validateProject(badMid).some((i) => i.code === "bad-leads" && i.refs?.includes("reg")));

  const badLeg = placeLeadedHoles(EMPTY_PROJECT, "button", ["1-a", "2-a", "bogus", "4-a"], undefined, "b1");
  assert.ok(validateProject(badLeg).some((i) => i.code === "bad-leads" && i.refs?.includes("b1")));
});

test("flags an off-board middle lead or leg, not only the endpoints", () => {
  const mid = placeLeaded(EMPTY_PROJECT, "lm7805", "29-a", "31-a", undefined, "reg", "30-c");
  // mini board has 17 rows: every lead is off board, including mid
  const mini = { ...mid, board: "mini" as const };
  assert.ok(validateProject(mini).some((i) => i.code === "off-board" && i.refs?.includes("reg")));

  const legs = placeLeadedHoles(EMPTY_PROJECT, "button", ["15-j", "16-j", "17-j", "31-j"], undefined, "b1");
  assert.ok(validateProject(legs).some((i) => i.code === "off-board" && i.refs?.includes("b1")));
});

test("flags wires that end on a hole outside the board", () => {
  const offBoardCol = addWire(EMPTY_PROJECT, "10-a", "31-a", "#c45c4a", "w1");
  assert.ok(validateProject(offBoardCol).some((i) => i.code === "off-board" && i.refs?.includes("w1")));

  const offBoardRail = addWire(EMPTY_PROJECT, "LP-10", "LP-31", "#c45c4a", "w2");
  assert.ok(validateProject(offBoardRail).some((i) => i.code === "off-board" && i.refs?.includes("w2")));

  const inBounds = addWire(EMPTY_PROJECT, "LP-10", "10-a", "#c45c4a", "w3");
  assert.equal(
    validateProject(inBounds).some((i) => i.code === "off-board"),
    false,
  );
});

test("lead collisions compare canonical hole names", () => {
  let project = placeLeaded(EMPTY_PROJECT, "resistor", "10-A", "12-a", "1k", "r1");
  project = placeLeaded(project, "resistor", "10-a", "12-b", "1k", "r2");
  const collisions = validateProject(project).filter((i) => i.code === "collision");
  assert.equal(collisions.length, 1);
  assert.match(collisions[0]!.message, /10-a is used by r1 and r2/);
});
