import { visibleDamage } from "server/routers/match/battlefield-animation";
import assert from "node:assert/strict";
import test from "node:test";
import { prepareStarcraftAction } from "shared/match-logic/events/action-to-event";
import { mainActionSchema } from "shared/schemas/action";
import type { Path, Position } from "shared/schemas/position";
import type { ActiveAbilityId } from "shared/starcraft/abilities";
import {
  getStarcraftAbilityOptions,
  starcraftAbilityTargetPositions,
  visibleStrafeTargets,
} from "shared/starcraft/active-abilities";
import { canStarcraftAttack } from "shared/starcraft/combat";
import type { MainEventWithSubEvents } from "shared/types/events";
import { act, apply, attack, move, passRound, scenario } from "./starcraft-scenario";

function cast(abilityId: ActiveAbilityId, path: Path, target?: Position) {
  return move(path, { type: "starcraftAbility", abilityId, target });
}

void test("Heal uses the destination, honors Nano Projectors and caps biological targets at full HP", () => {
  const { match, add } = scenario();
  const medic = add(0, "medic", [0, 0], { energy: 100 });
  const marine = add(0, "marine", [2, 0], { hp: 65 });
  const marauder = add(0, "marauder", [1, 2], { hp: 98 });
  add(0, "vulture", [2, 1], { hp: 65 });
  add(1, "zealot", [1, 1], { hp: 65 });
  const path: Path = [
    [0, 0],
    [1, 0],
  ];
  assert.deepEqual(starcraftAbilityTargetPositions(medic, path, "heal"), [[2, 0]]);
  assert.throws(
    () => prepareStarcraftAction(match, cast("heal", path, [0, 0])),
    /Invalid ability target/,
  );
  assert.throws(
    () => prepareStarcraftAction(match, cast("heal", path, [1, 1])),
    /Invalid ability target/,
  );
  assert.throws(
    () => prepareStarcraftAction(match, cast("heal", path, [2, 1])),
    /Invalid ability target/,
  );
  assert.equal(medic.getEnergy(), 100);
  assert.equal(medic.data.isReady, true);
  const healed = act(match, cast("heal", path, [2, 0]));
  assert.equal(healed.type, "move");
  assert.equal(healed.subEvent.type, "starcraftAbility");
  assert.deepEqual(healed.subEvent.affected, [{ position: [2, 0], hp: 85 }]);
  assert.equal(marine.getHP(), 85);
  assert.equal(medic.getEnergy(), 75);
  assert.throws(() => prepareStarcraftAction(match, cast("heal", [[1, 0]], [2, 0])), /waited unit/);
  passRound(match);

  medic.player.data.research = ["R008"];
  act(match, cast("heal", [[1, 0]], [1, 2]));
  assert.equal(marauder.getHP(), 100);
  assert.equal(medic.getEnergy(), 60);
});

void test("Storm splashes the moved caster, friendly units and concealed units in a nonlethal cross", () => {
  const { match, add } = scenario(true);
  const templar = add(1, "highTemplar", [0, 1]);
  const friendly = add(1, "zealot", [2, 0], { hp: 13 });
  const enemy = add(0, "banshee", [3, 1], { hp: 25 });
  enemy.player.data.research = ["R013"];
  enemy.setStarcraftCloaked(true);
  const diagonal = add(0, "marine", [3, 2]);
  act(match, { type: "passTurn" });
  assert.equal(templar.player.team.canSeeStarcraftUnit(enemy), false);
  const storm = act(
    match,
    cast(
      "psionicStorm",
      [
        [0, 1],
        [1, 1],
      ],
      [2, 1],
    ),
  );
  assert.equal(storm.type, "move");
  assert.equal(storm.subEvent.type, "starcraftAbility");
  assert.equal(templar.getHP(), 80);
  assert.equal(friendly.getHP(), 1);
  assert.equal(enemy.getHP(), 5);
  assert.equal(diagonal.getHP(), 100);
  assert.equal(templar.getEnergy(), 10);
  assert.ok(storm.subEvent.affected.some(({ position }) => position[0] === 1 && position[1] === 1));
  assert.equal(templar.data.isReady, false);
});

void test("Storm may choose centers in fog and spends exactly 50 energy in exchange for the effect", () => {
  const { match, add } = scenario(true);
  const templar = add(0, "highTemplar", [0, 0], { energy: 49 });
  const hiddenEnemy = add(1, "marine", [3, 1]);
  const path: Path = [[0, 0]];
  assert.equal(templar.player.team.canSeeStarcraftUnit(hiddenEnemy), false);
  assert.deepEqual(getStarcraftAbilityOptions(templar, path), []);
  assert.throws(
    () => prepareStarcraftAction(match, cast("psionicStorm", path, [3, 0])),
    /unavailable/,
  );
  templar.setStarcraftEnergy(50);
  const centers = starcraftAbilityTargetPositions(templar, path, "psionicStorm");
  assert.ok(centers.some(([x, y]) => x === 3 && y === 0));
  assert.equal(
    centers.some(([x, y]) => x === 4 && y === 0),
    false,
  );

  act(match, cast("psionicStorm", path, [3, 0]));
  assert.equal(templar.getEnergy(), 0);
  assert.equal(hiddenEnemy.getHP(), 80);
});

void test("Banshee Cloak is researched, permits attacks, pays upkeep, and drops before regeneration", () => {
  const { match, add } = scenario();
  const banshee = add(0, "banshee", [0, 0], { energy: 35 });
  const enemy = add(1, "marine", [3, 0]);
  const detector = add(1, "observer", [2, 1]);
  assert.throws(() => prepareStarcraftAction(match, cast("cloak", [[0, 0]])), /unavailable/);
  banshee.player.data.research = ["R013", "R014"];
  banshee.setStarcraftEnergy(24);
  assert.throws(() => prepareStarcraftAction(match, cast("cloak", [[0, 0]])), /unavailable/);
  banshee.setStarcraftEnergy(35);
  act(
    match,
    cast("cloak", [
      [0, 0],
      [1, 0],
    ]),
  );
  assert.equal(banshee.getEnergy(), 10);
  assert.equal(banshee.isStarcraftCloaked(), true);
  assert.equal(enemy.player.team.canSeeStarcraftUnit(banshee), false);
  assert.equal(canStarcraftAttack(banshee, [1, 0], enemy), true);
  assert.equal(detector.isStarcraftCloaked(), true);
  assert.equal(detector.getEnergy(), null);
  assert.equal(getStarcraftAbilityOptions(detector, [[2, 1]]).length, 0);
  assert.equal(
    mainActionSchema.safeParse({
      type: "move",
      path: [[2, 1]],
      subAction: {
        type: "starcraftAbility",
        abilityId: "permanentCloak",
      },
    }).success,
    false,
  );

  passRound(match);
  assert.equal(banshee.getEnergy(), 0);
  assert.equal(banshee.isStarcraftCloaked(), true);
  passRound(match);
  assert.equal(banshee.getEnergy(), 15);
  assert.equal(banshee.isStarcraftCloaked(), false);
});

void test("Decloak is free, consumes the action, and reveals the Banshee even at zero energy", () => {
  const { match, add } = scenario();
  const banshee = add(0, "banshee", [0, 0], { energy: 0 });
  const observer = add(1, "observer", [2, 0]);
  banshee.player.data.research = ["R013"];
  banshee.setStarcraftCloaked(true);
  assert.deepEqual(getStarcraftAbilityOptions(banshee, [[0, 0]]), [{ id: "decloak", cost: 0 }]);
  assert.equal(observer.player.team.canSeeStarcraftUnit(banshee), false);
  act(match, cast("decloak", [[0, 0]]));
  assert.equal(banshee.getEnergy(), 0);
  assert.equal(banshee.data.isReady, false);
  assert.equal(observer.player.team.canSeeStarcraftUnit(banshee), true);
});

void test("Yamato uses fixed lethal damage at range, charges energy, and replays without counterfire", () => {
  const setup = () => {
    const { match, add } = scenario(false, [[[4, 0], { type: "hq", playerSlot: 1 }]]);
    const cruiser = add(0, "battlecruiser", [0, 0], { hp: 5, energy: 75 });
    const archon = add(1, "archon", [4, 0], { hp: 90 });
    add(1, "observer", [3, 1]);
    return { match, cruiser, archon };
  };

  const { match, cruiser, archon } = setup();
  const path: Path = [
    [0, 0],
    [1, 0],
  ];
  assert.throws(
    () => prepareStarcraftAction(match, cast("yamatoCannon", [[0, 0]], [4, 0])),
    /Invalid ability target/,
  );
  assert.throws(
    () => prepareStarcraftAction(match, cast("yamatoCannon", path, [3, 1])),
    /Invalid ability target/,
  );
  const event = prepareStarcraftAction(match, cast("yamatoCannon", path, [4, 0]));
  assert.deepEqual(
    visibleDamage(event, cruiser.player.team)?.map((group) => group.map(({ hp }) => hp)),
    [[0]],
  );
  apply(match, event);
  assert.equal(event.type, "move");
  assert.equal(event.subEvent.type, "starcraftAbility");
  assert.deepEqual(event.subEvent.affected, [{ position: [4, 0], hp: 0, damage: 90 }]);
  assert.equal(archon.getHP(), 0);
  assert.equal(cruiser.getHP(), 5);
  assert.equal(cruiser.getEnergy(), 0);
  const replay = setup();
  apply(replay.match, JSON.parse(JSON.stringify(event)) as MainEventWithSubEvents);
  assert.deepEqual(
    replay.match.units.map(({ data }) => data),
    match.units.map(({ data }) => data),
  );
});

void test("Strafe applies once per enemy aircraft across the entire route and consumes the action", () => {
  const { match, add } = scenario();
  const phoenix = add(0, "phoenix", [1, 1]);
  const start = add(1, "viking", [0, 1]);
  const repeated = add(1, "viking", [2, 1]);
  const end = add(1, "viking", [3, 3], { hp: 7 });
  const ground = add(1, "marine", [0, 2]);
  const observer = add(1, "observer", [3, 2]);
  const cloaked = add(1, "banshee", [1, 0]);
  cloaked.setStarcraftCloaked(true);
  const ally = add(0, "viking", [3, 1]);
  const path: Path = [
    [1, 1],
    [1, 2],
    [2, 2],
    [2, 3],
  ];
  assert.throws(() => prepareStarcraftAction(match, cast("strafe", path)), /unavailable/);
  phoenix.player.data.research = ["R025"];
  assert.throws(() => prepareStarcraftAction(match, cast("strafe", [[1, 1]])), /unavailable/);
  assert.throws(() => prepareStarcraftAction(match, cast("strafe", path, [2, 2])), /unavailable/);
  assert.equal(phoenix.player.team.canSeeStarcraftUnit(observer), true);
  assert.deepEqual(visibleStrafeTargets(phoenix, path), [
    [0, 1],
    [2, 1],
    [3, 3],
  ]);
  const strafe = prepareStarcraftAction(match, cast("strafe", path));
  assert.deepEqual(
    visibleDamage(strafe, phoenix.player.team)?.map((group) => group.map(({ hp }) => hp)),
    [[80, 80, 1]],
  );
  apply(match, strafe);
  assert.equal(strafe.type, "move");
  assert.deepEqual(strafe.path, path);
  assert.equal(strafe.subEvent.type, "starcraftAbility");
  assert.equal(strafe.subEvent.affected.length, 3);
  assert.equal(start.getHP(), 80);
  assert.equal(repeated.getHP(), 80);
  assert.equal(end.getHP(), 1);

  for (const unit of [ground, observer, cloaked, ally, phoenix]) {
    assert.equal(unit.getHP(), 100);
  }

  assert.throws(() => prepareStarcraftAction(match, attack([[2, 3]], [3, 3])), /waited unit/);
});

void test("Strafe preview hides unknown aircraft and a trapped route cancels Strafe", () => {
  const { match, add } = scenario(true);
  const phoenix = add(0, "phoenix", [0, 0]);
  phoenix.player.data.research = ["R025"];
  const hiddenByFog = add(1, "viking", [4, 1]);
  const path: Path = [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
    [4, 0],
  ];
  assert.equal(phoenix.player.team.canSeeStarcraftUnit(hiddenByFog), false);
  assert.deepEqual(visibleStrafeTargets(phoenix, path), []);
  act(match, cast("strafe", path));
  assert.equal(hiddenByFog.getHP(), 80);

  const trapped = scenario(true);
  const mover = trapped.add(0, "phoenix", [0, 0]);
  mover.player.data.research = ["R025"];
  trapped.add(1, "observer", [2, 0]);
  const comparison = trapped.add(1, "viking", [1, 1]);
  const event = act(trapped.match, cast("strafe", path));
  assert.equal(event.type, "move");
  assert.equal(event.trap, true);
  assert.deepEqual(event.subEvent, { type: "wait" });
  assert.deepEqual(mover.data.position, [1, 0]);
  assert.equal(comparison.getHP(), 100);
});
