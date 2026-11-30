import assert from "node:assert/strict";
import test from "node:test";
import { getAttackableTiles } from "shared/match-logic/pathing";
import { isSamePosition, type Position } from "shared/schemas/position";
import { scenario } from "./starcraft-scenario";

const contains = (coverage: Position[], tile: Position) =>
  coverage.some((position) => isSamePosition(position, tile));

void test("inspection uses effective mobile range, traversable routes and legal weapon targets", () => {
  const { match, add } = scenario(false, [
    [[0, 1], { type: "sea" }],
    [[1, 0], { type: "sea" }],
  ]);
  const dragoon = add(1, "dragoon", [0, 0]);
  add(0, "marine", [0, 3]);
  assert.equal(contains(getAttackableTiles(match, dragoon), [0, 3]), false);
  dragoon.player.data.research = ["R003"];
  assert.equal(contains(getAttackableTiles(match, dragoon), [0, 3]), true);
  assert.equal(contains(getAttackableTiles(match, dragoon), [0, 4]), false);

  const viking = add(0, "viking", [8, 2]);
  add(1, "zealot", [8, 3]);
  assert.equal(contains(getAttackableTiles(match, viking), [8, 3]), false);
  assert.equal(contains(getAttackableTiles(match, viking), [6, 2]), true);
});

void test("stationary attackers stay at their origin and empty weapons have no coverage", () => {
  const { match, add } = scenario();
  const tank = add(0, "siegeTank", [4, 2]);
  const positions = getAttackableTiles(match, tank);
  const { minRange, maxRange } = tank.getAttackRange()!;
  assert.ok(minRange > 1);
  assert.equal(contains(positions, [4, 3]), false);
  assert.equal(contains(positions, [4 + maxRange, 2]), true);
  assert.equal(contains(positions, [5 + maxRange, 2]), false);
  assert.deepEqual(getAttackableTiles(match, tank, [4, 3]), []);
  tank.setAmmo(0);
  assert.deepEqual(getAttackableTiles(match, tank), []);
  assert.deepEqual(getAttackableTiles(match, add(1, "observer", [4, 3])), []);
});
