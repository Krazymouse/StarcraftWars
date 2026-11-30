import assert from "node:assert/strict";
import test from "node:test";
import { visibleDamage } from "server/routers/match/battlefield-animation";
import { diffStarcraftView, starcraftViewForTeam } from "server/routers/match/starcraft-view";
import { prepareStarcraftAction } from "shared/match-logic/events/action-to-event";
import { applyStarcraftBoardUpdate } from "shared/types/battlefield";
import { act, apply, attack, move, scenario } from "./starcraft-scenario";

void test("fog mask follows allied mountain vision, forest concealment and source removal", () => {
  const { match, add } = scenario(
    true,
    [
      [[4, 2], { type: "mountain" }],
      [[6, 2], { type: "forest" }],
      [[8, 2], { type: "base", playerSlot: 2 }],
    ],
    [0, 0, 1],
  );
  const viewer = match.getPlayerBySlot(0)!.team;
  const scout = add(1, "marine", [4, 2]);
  const forest = add(2, "zealot", [6, 2]);
  const cloaked = add(2, "observer", [7, 2]);
  const before = structuredClone(starcraftViewForTeam(match, viewer));
  assert.equal(before.visibleTiles?.[2 * match.map.width + 8], true);
  assert.equal(before.visibleTiles?.[2 * match.map.width + 6], false);
  assert.equal(
    before.units.some((unit) => unit.type === forest.data.type || unit.type === cloaked.data.type),
    false,
  );

  scout.remove();
  const after = starcraftViewForTeam(match, viewer);
  const delta = diffStarcraftView(before, after);
  assert.ok(delta);
  const merged = applyStarcraftBoardUpdate(before, delta);
  assert.deepEqual(merged.visibleTiles, after.visibleTiles);
  assert.equal(merged.visibleTiles?.[2 * match.map.width + 8], false);
  assert.equal(
    merged.changeableTiles[0].type === "base" && merged.changeableTiles[0].playerSlot,
    -1,
  );

  const clear = scenario();
  assert.equal(starcraftViewForTeam(clear.match, clear.match.teams[0]).visibleTiles, undefined);
});

void test("damage groups separate a hit from its counter and include only visible area targets", () => {
  const { match, add } = scenario();
  const marine = add(0, "marine", [2, 2]);
  add(1, "zealot", [3, 2]);
  const hit = prepareStarcraftAction(match, attack([[2, 2]], [3, 2]));
  const groups = visibleDamage(hit, marine.player.team);
  assert.deepEqual(
    groups?.map((group) => group.map(({ unit }) => unit.type)),
    [["zealot"], ["marine"]],
  );
  assert.ok(
    groups?.every((group) =>
      group.every(({ unit, hp }) => unit.stats !== "hidden" && unit.stats.hp === 100 && hp < 100),
    ),
  );

  const fog = scenario(true);
  const ally = fog.add(0, "marine", [9, 2]);
  const templar = fog.add(0, "highTemplar", [8, 2]);
  const enemy = fog.add(1, "observer", [10, 3]);
  const storm = prepareStarcraftAction(
    fog.match,
    move([[8, 2]], {
      type: "starcraftAbility",
      abilityId: "psionicStorm",
      target: [9, 3],
    }),
  );
  assert.equal(storm.type, "move");
  assert.equal(storm.subEvent.type, "starcraftAbility");
  assert.equal(
    storm.subEvent.affected.some(
      ({ position }) =>
        position === enemy.data.position || position.join() === enemy.data.position.join(),
    ),
    true,
  );
  const splash = visibleDamage(storm, templar.player.team);
  assert.deepEqual(
    splash?.map((group) => group.map(({ unit }) => unit.position)),
    [[ally.data.position]],
  );
  apply(fog.match, storm);
  assert.equal(enemy.getHP(), 80);
});

void test("earlier damage events replay their original cap while new ones use 300 per star", () => {
  const fresh = () => {
    const fixture = scenario();
    const marine = fixture.add(0, "marine", [2, 2]);
    fixture.add(1, "zealot", [3, 2]);
    marine.player.data.powerMeter = 2699;
    return { ...fixture, marine };
  };

  const current = fresh();
  const hit = act(current.match, attack([[2, 2]], [3, 2]));
  assert.equal(current.marine.player.data.powerMeter, 1800);
  assert.equal(hit.type, "move");
  assert.equal(hit.subEvent.type, "attack");
  assert.ok(hit.subEvent.starcraft);
  assert.equal(hit.subEvent.starcraft.chargePerStar, 300);

  const previous = fresh();
  delete hit.subEvent.starcraft.chargePerStar;
  apply(previous.match, hit);
  assert.equal(previous.marine.player.data.powerMeter, 2700);
});
