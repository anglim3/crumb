import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_PROJECT } from "./examples.ts";
import { resolveEndpoint } from "./layout.ts";
import { placeLeaded, placeLeadedHoles } from "./mutate.ts";

const hole = (row: number, col: string) => ({ kind: "terminal", row, col });

test("2-pin parts resolve both leads by id, name, and position", () => {
  const project = placeLeaded(EMPTY_PROJECT, "resistor", "10-a", "14-a", "1k", "r1");
  assert.deepEqual(resolveEndpoint(project, "r1.a"), hole(10, "a"));
  assert.deepEqual(resolveEndpoint(project, "r1.b"), hole(14, "a"));
  assert.deepEqual(resolveEndpoint(project, "r1.A"), hole(10, "a"));
  assert.deepEqual(resolveEndpoint(project, "r1.1"), hole(10, "a"));
  assert.deepEqual(resolveEndpoint(project, "r1.2"), hole(14, "a"));
});

test("4-pin parts resolve every lead, including legs after mid", () => {
  const project = placeLeadedHoles(EMPTY_PROJECT, "dht22", ["20-j", "21-j", "22-j", "23-j"], undefined, "s1");
  assert.deepEqual(resolveEndpoint(project, "s1.1"), hole(20, "j"));
  assert.deepEqual(resolveEndpoint(project, "s1.2"), hole(21, "j"));
  assert.deepEqual(resolveEndpoint(project, "s1.DATA"), hole(21, "j"));
  assert.deepEqual(resolveEndpoint(project, "s1.3"), hole(22, "j"));
  assert.deepEqual(resolveEndpoint(project, "s1.NC"), hole(22, "j"));
  assert.deepEqual(resolveEndpoint(project, "s1.4"), hole(23, "j"));
  assert.deepEqual(resolveEndpoint(project, "s1.GND"), hole(23, "j"));

  const button = placeLeadedHoles(EMPTY_PROJECT, "button", ["1-a", "2-a", "3-a", "4-a"], undefined, "b1");
  assert.deepEqual(resolveEndpoint(button, "b1.3"), hole(3, "a"));
  assert.deepEqual(resolveEndpoint(button, "b1.4"), hole(4, "a"));
});

test("3-pin parts resolve mid by its name as well as position 2", () => {
  const project = placeLeaded(EMPTY_PROJECT, "pot", "5-a", "7-a", undefined, "vr1", "6-a");
  assert.deepEqual(resolveEndpoint(project, "vr1.WIPER"), hole(6, "a"));
  assert.deepEqual(resolveEndpoint(project, "vr1.2"), hole(6, "a"));
  assert.deepEqual(resolveEndpoint(project, "vr1.3"), hole(7, "a"));
  assert.equal(resolveEndpoint(project, "vr1.nope"), null);
  assert.equal(resolveEndpoint(project, "vr1.9"), null);
});

test("switch and LED pin names still resolve", () => {
  const sw = placeLeaded(EMPTY_PROJECT, "limit-switch-nc", "12-a", "13-a", undefined, "sw1");
  assert.deepEqual(resolveEndpoint(sw, "sw1.com"), hole(12, "a"));
  assert.deepEqual(resolveEndpoint(sw, "sw1.nc"), hole(13, "a"));
  const led = placeLeaded(EMPTY_PROJECT, "led", "10-a", "14-a", undefined, "d1");
  assert.deepEqual(resolveEndpoint(led, "d1.k"), hole(14, "a"));
  assert.deepEqual(resolveEndpoint(led, "d1.2"), hole(14, "a"));
});
