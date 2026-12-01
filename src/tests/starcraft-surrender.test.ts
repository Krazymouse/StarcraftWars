import assert from "node:assert/strict";
import test from "node:test";
import {
  applySurrenderEvent,
  createSurrenderEvent,
} from "shared/match-logic/events/handlers/surrender";
import { scenario } from "./starcraft-scenario";

void test("surrender removes an active player and passes their turn when two teams remain", () => {
  const { add, match } = scenario(true, [], [0, 1, 2]);
  const first = add(0, "marine", [0, 0]).player;
  add(1, "zealot", [2, 0]);
  add(2, "zealot", [3, 0]);
  const event = createSurrenderEvent(first);
  assert.ok(event.handoff);
  assert.equal(event.winningTeamPlayerIds, undefined);
  applySurrenderEvent(match, event);
  assert.equal(match.status, "playing");
  assert.equal(first.data.status, "surrendered");
  assert.equal(match.getUnit([0, 0]), undefined);
  assert.equal(match.getCurrentTurnPlayer().data.slot, 1);
});
