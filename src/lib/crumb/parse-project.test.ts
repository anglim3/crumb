import assert from "node:assert/strict";
import { test } from "node:test";
import { EXAMPLE_555, EMPTY_PROJECT } from "./examples.ts";
import { parseProject } from "./mutate.ts";

const base = () => ({ version: 1, name: "Test", board: "half", parts: [], wires: [] });

test("accepts valid projects and returns them unchanged", () => {
  assert.equal(parseProject(EXAMPLE_555), EXAMPLE_555);
  assert.deepEqual(parseProject(base()), base());
});

test("rejects an unknown or malformed board size", () => {
  assert.throws(() => parseProject({ ...base(), board: "giant" }), /Unknown board size/);
  assert.throws(() => parseProject({ ...base(), board: "toString" }), /Unknown board size/);
  assert.throws(() => parseProject({ ...base(), board: 7 }), /Unknown board size/);
  assert.throws(() => parseProject({ ...base(), board: "" }), /Missing board size/);
});

test("rejects malformed parts before they can crash the editor", () => {
  assert.throws(() => parseProject({ ...base(), parts: [null] }), /Not a Crumb file/);
  assert.throws(() => parseProject({ ...base(), parts: [{ kind: "dip", def: "ne555", anchor: "10-e" }] }));
  assert.throws(
    () => parseProject({ ...base(), parts: [{ kind: "dip", id: "u1", def: "ne555" }] }),
    /missing its pin 1 hole/,
  );
  assert.throws(
    () => parseProject({ ...base(), parts: [{ kind: "leaded", id: "r1", def: "resistor", from: "1-a" }] }),
    /needs from and to holes/,
  );
  assert.throws(
    () =>
      parseProject({
        ...base(),
        parts: [{ kind: "leaded", id: "r1", def: "resistor", from: "1-a", to: "4-a", legs: "2-a" }],
      }),
    /invalid extra leads/,
  );
  assert.throws(
    () => parseProject({ ...base(), parts: [{ kind: "module", id: "m1", def: "uno", slot: 2, offsetRow: 3 }] }),
    /needs a side and a row/,
  );
  assert.throws(() => parseProject({ ...base(), parts: [{ kind: "widget", id: "x1", def: "ne555" }] }), /unknown kind/);
  assert.throws(
    () =>
      parseProject({
        ...base(),
        parts: [
          { kind: "dip", id: "u1", def: "ne555", anchor: "10-e" },
          { kind: "dip", id: "u1", def: "ne555", anchor: "15-e" },
        ],
      }),
    /Duplicate part id/,
  );
});

test("rejects malformed wires", () => {
  assert.throws(() => parseProject({ ...base(), wires: [null] }), /Not a Crumb file/);
  assert.throws(
    () => parseProject({ ...base(), wires: [{ id: "w1", from: "1-a", to: "2-a" }] }),
    /needs from, to, and a color/,
  );
  assert.throws(
    () =>
      parseProject({
        ...base(),
        wires: [
          { id: "w1", from: "1-a", to: "2-a", color: "#000" },
          { id: "w1", from: "3-a", to: "4-a", color: "#000" },
        ],
      }),
    /Duplicate wire id/,
  );
});

test("rejects non-object documents and wrong versions", () => {
  for (const junk of [null, undefined, 42, "crumb", [], { ...base(), version: 2 }, { ...base(), parts: {} }]) {
    assert.throws(() => parseProject(junk), /Not a Crumb file|Missing board size|Not a Crumb/);
  }
  assert.equal(parseProject(EMPTY_PROJECT).board, "half");
});
