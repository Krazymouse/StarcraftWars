import assert from "node:assert/strict";
import test from "node:test";
import { prepareStarcraftAction } from "shared/match-logic/events/action-to-event";
import {
  AvailableSubActions,
  getAvailableSubActions,
} from "shared/match-logic/events/available-sub-actions";
import type { Tile } from "shared/schemas/tile";
import {
  canStarcraftAttack,
  getStarcraftCombatOutcome,
  starcraftDamage,
} from "shared/starcraft/combat";
import type { StarcraftUnitId } from "shared/starcraft/unit-registry";
import type { MainEventWithSubEvents } from "shared/types/events";
import { act, apply, attack, move, passRound, scenario } from "./starcraft-scenario";

void test("client and server agree on moved ranged attacks and store luck, HP and counter ammo for replay", () => {
  const setup = () => {
    const { match, add } = scenario();
    const marine = add(0, "marine", [0, 1]);
    const siegeTank = add(1, "siegeTank", [3, 1]);
    return { match, marine, siegeTank };
  };

  const { match, marine, siegeTank } = setup();
  assert.equal(
    getAvailableSubActions(match, marine.player, marine, [1, 1], true).has(
      AvailableSubActions.Attack,
    ),
    true,
  );
  const zeroLuck = getStarcraftCombatOutcome(marine, [1, 1], siegeTank, 0, 0);
  assert.deepEqual(zeroLuck, { damage: 8, counterDamage: 90 });
  const action = attack(
    [
      [0, 1],
      [1, 1],
    ],
    [3, 1],
  );
  const event = prepareStarcraftAction(match, action);
  assert.equal(event.type, "move");
  assert.equal(event.subEvent.type, "attack");
  assert.ok(event.subEvent.starcraft);
  assert.ok(event.subEvent.starcraft.attackLuck >= 0 && event.subEvent.starcraft.attackLuck <= 9);
  assert.ok(event.subEvent.starcraft.counterLuck !== undefined);
  apply(match, JSON.parse(JSON.stringify(event)) as MainEventWithSubEvents);
  assert.deepEqual(marine.data.position, [1, 1]);
  assert.equal(siegeTank.getAmmo(), 4);
  assert.equal(marine.getHP(), event.subEvent.attackerHP);
  assert.equal(siegeTank.getHP(), event.subEvent.defenderHP);

  const replay = setup();
  apply(replay.match, event);
  assert.deepEqual(
    replay.match.units.map((unit) => unit.data),
    match.units.map((unit) => unit.data),
  );
});

void test("range, stationarity, ammo, target class and ownership are enforced before moving", () => {
  const { match, add } = scenario();
  const tank = add(0, "siegeTank", [0, 0]);
  const viking = add(0, "viking", [0, 3], { ammo: 0 });
  const ground = add(1, "dragoon", [3, 0]);
  const air = add(1, "phoenix", [1, 3]);
  const distantGround = add(1, "zealot", [6, 0]);

  assert.equal(canStarcraftAttack(tank, [0, 0], ground), true);
  assert.equal(canStarcraftAttack(tank, [0, 0], distantGround), false);
  assert.equal(canStarcraftAttack(tank, [1, 0], ground), false);
  assert.throws(
    () =>
      prepareStarcraftAction(
        match,
        attack(
          [
            [0, 0],
            [1, 0],
          ],
          [3, 0],
        ),
      ),
    /Cannot attack/,
  );
  assert.throws(() => prepareStarcraftAction(match, attack([[0, 3]], [1, 3])), /Cannot attack/);
  assert.throws(() => prepareStarcraftAction(match, attack([[3, 0]], [0, 0])), /don't own/);
  assert.deepEqual(tank.data.position, [0, 0]);
  assert.equal(tank.data.isReady, true);
  assert.equal(tank.getAmmo(), 5);

  viking.setAmmo(1);
  assert.equal(canStarcraftAttack(viking, [0, 3], air), true);
  assert.equal(canStarcraftAttack(viking, [3, 1], ground), false);
  assert.equal(canStarcraftAttack(tank, [0, 0], air), false);
  act(match, attack([[0, 3]], [1, 3]));
  assert.equal(viking.getAmmo(), 0);
});

void test("defense caps at 190, legal damage floors to one, and air ignores terrain", () => {
  assert.equal(starcraftDamage(100, 100, 100, 180, 4, 0), 10);
  assert.equal(starcraftDamage(5, 1, 100, 190, 0, 0), 1);
  assert.equal(starcraftDamage(55, 100, 100, 100, 1, 9), 57);

  const damageAt = (tile: Tile, type: StarcraftUnitId) => {
    const { add } = scenario(false, [[[1, 0], tile]]);
    const attacker = add(0, "marine", [0, 0]);
    const defender = add(1, type, [1, 0]);
    return getStarcraftCombatOutcome(attacker, [0, 0], defender, 0, 0)?.damage;
  };

  assert.equal(
    damageAt({ type: "mountain" }, "phoenix"),
    damageAt({ type: "road", variant: "right-left" }, "phoenix"),
  );
  assert.equal(damageAt({ type: "mountain" }, "zealot"), 15);
});

void test("capture uses displayed HP, changes production and income, and ends on HQ capture", () => {
  const { match, add } = scenario(false, [
    [[1, 0], { type: "port", playerSlot: -1 }],
    [[2, 0], { type: "hq", playerSlot: 1 }],
    [[3, 0], { type: "city", playerSlot: 1 }],
  ]);
  const marine = add(0, "marine", [0, 0], { hp: 96 });
  add(1, "phoenix", [8, 1]);
  assert.equal(
    getAvailableSubActions(match, marine.player, marine, [1, 0], true).has(
      AvailableSubActions.Capture,
    ),
    true,
  );
  act(
    match,
    move(
      [
        [0, 0],
        [1, 0],
      ],
      { type: "ability" },
    ),
  );
  assert.ok("currentCapturePoints" in marine.data);
  assert.equal(marine.data.currentCapturePoints, 10);
  passRound(match);
  act(match, move([[1, 0]], { type: "ability" }));
  assert.ok(marine.player.owns(match.getTile([1, 0])));
  assert.equal(marine.player.getFundsPerTurn(), 50);

  passRound(match);
  act(
    match,
    move(
      [
        [1, 0],
        [2, 0],
      ],
      { type: "ability" },
    ),
  );
  passRound(match);
  act(match, move([[2, 0]], { type: "ability" }));
  assert.equal(match.status, "finished");
  assert.equal(match.getPlayerBySlot(1)?.data.status, "captured");
  assert.equal(match.getUnit([8, 1]), undefined);
  assert.deepEqual(match.getTile([3, 0]), { type: "city", playerSlot: -1, position: [3, 0] });
});

void test("joining uses the action, rounds energy by precise HP weights and refunds excess displayed HP", () => {
  const { match, add } = scenario();
  const source = add(0, "banshee", [0, 0], { hp: 53, ammo: 3, energy: 10 });
  const target = add(0, "banshee", [1, 0], { hp: 52, ammo: 2, energy: 80 });
  assert.equal(
    getAvailableSubActions(match, source.player, source, [1, 0], true).has(
      AvailableSubActions.Join,
    ),
    true,
  );
  assert.throws(
    () =>
      prepareStarcraftAction(
        match,
        attack(
          [
            [0, 0],
            [1, 0],
          ],
          [2, 0],
        ),
      ),
    /Joining uses/,
  );
  act(
    match,
    move([
      [0, 0],
      [1, 0],
    ]),
  );
  assert.equal(match.getUnit([0, 0]), undefined);
  assert.equal(target.getHP(), 100);
  assert.equal(target.getEnergy(), 44);
  assert.equal(target.getAmmo(), 4);
  assert.equal(target.data.isReady, false);
  assert.equal(target.player.data.funds, 90);
});

void test("repairs charge only restored HP and always refill eligible finite ammo", () => {
  const { match, add } = scenario(false, [
    [[0, 0], { type: "port", playerSlot: 0 }],
    [[1, 0], { type: "port", playerSlot: 0 }],
    [[2, 0], { type: "airport", playerSlot: 0 }],
    [[3, 0], { type: "lab", playerSlot: 0 }],
    [[4, 0], { type: "commtower", playerSlot: 0 }],
  ]);
  const tank = add(0, "siegeTank", [0, 0], { hp: 53, ammo: 0 });
  const observer = add(0, "observer", [1, 0], { hp: 50 });
  const banshee = add(0, "banshee", [2, 0], { hp: 99, ammo: 0, energy: 25 });
  const medic = add(0, "medic", [3, 0], { hp: 85, energy: 50 });
  assert.equal(tank.player.getFundsPerTurn(), 200);
  passRound(match);
  assert.equal(tank.getHP(), 73);
  assert.equal(tank.getAmmo(), 5);
  assert.equal(observer.getHP(), 50);
  assert.equal(banshee.getHP(), 100);
  assert.equal(banshee.getEnergy(), 35);
  assert.equal(banshee.getAmmo(), 4);
  assert.equal(medic.getHP(), 100);
  assert.equal(tank.player.data.funds, 100);

  match.rules.fundsPerProperty = 0;
  tank.player.data.funds = 79;
  tank.setAmmo(0);
  passRound(match);
  assert.equal(tank.getHP(), 73);
  assert.equal(tank.getAmmo(), 5);
  assert.equal(tank.player.data.funds, 79);
});

void test("cloak requires orthogonal adjacency with fog disabled and forest uses fog visibility", () => {
  const clear = scenario();
  const marine = clear.add(0, "marine", [0, 0]);
  const observer = clear.add(1, "observer", [1, 1]);
  assert.equal(canStarcraftAttack(marine, [0, 0], observer), false);
  assert.throws(
    () =>
      prepareStarcraftAction(
        clear.match,
        attack(
          [
            [0, 0],
            [1, 0],
          ],
          [1, 1],
        ),
      ),
    /Cannot attack/,
  );
  clear.add(0, "viking", [1, 2]);
  assert.equal(canStarcraftAttack(marine, [0, 0], observer), true);

  const fog = scenario(true, [
    [[0, 0], { type: "mountain" }],
    [[2, 0], { type: "forest" }],
  ]);
  const infantry = fog.add(0, "marine", [0, 0]);
  const inForest = fog.add(1, "dragoon", [2, 0]);
  const inOpen = fog.add(1, "dragoon", [4, 0]);
  assert.equal(infantry.player.team.canSeeStarcraftUnit(inOpen), true);
  assert.equal(infantry.player.team.canSeeStarcraftUnit(inForest), false);
  assert.equal(infantry.player.team.canSeeStarcraftUnit(inOpen, infantry, [0, 1]), false);
  fog.add(0, "marine", [2, 1]);
  assert.equal(canStarcraftAttack(infantry, [0, 0], inForest), true);
});

void test("destroying the last enemy unit routes its player and ends the match", () => {
  const { match, add } = scenario();
  add(0, "marine", [0, 0]);
  add(1, "zealot", [1, 0], { hp: 1 });
  const event = act(match, attack([[0, 0]], [1, 0]));
  assert.equal(event.type, "move");
  assert.equal(event.subEvent.type, "attack");
  assert.equal(event.subEvent.starcraft?.eliminatedSlot, 1);
  assert.equal(match.status, "finished");
  assert.equal(match.getPlayerBySlot(1)?.data.status, "routed");
});

void test("terrain constrains paths while flight uses neither fuel nor energy", () => {
  const { match, add } = scenario(false, [
    [[1, 0], { type: "river", variant: "right-left" }],
    [[1, 1], { type: "sea" }],
    [[2, 1], { type: "pipe", variant: "right-left" }],
  ]);
  const marine = add(0, "marine", [0, 0]);
  const banshee = add(0, "banshee", [0, 1], { energy: 0 });
  const tank = add(0, "siegeTank", [2, 0]);

  assert.equal(marine.getMovementCost([1, 0]), 2);
  assert.equal(tank.getMovementCost([1, 0]), null);
  assert.throws(
    () =>
      prepareStarcraftAction(
        match,
        move([
          [2, 0],
          [1, 0],
        ]),
      ),
    /blocked terrain/,
  );
  assert.throws(
    () =>
      prepareStarcraftAction(
        match,
        move([
          [0, 1],
          [1, 1],
          [2, 1],
        ]),
      ),
    /blocked terrain/,
  );
  act(
    match,
    move([
      [0, 1],
      [1, 1],
    ]),
  );
  passRound(match);
  assert.equal(banshee.getHP(), 100);
  assert.equal(banshee.getFuel(), null);
  assert.equal(banshee.getEnergy(), 10);
  assert.equal(banshee.data.isReady, true);
});

void test("capture progress resets on movement and movement classification alone cannot grant capture", () => {
  const { match, add } = scenario(false, [
    [[1, 0], { type: "city", playerSlot: -1 }],
    [[0, 1], { type: "city", playerSlot: -1 }],
  ]);
  const marine = add(0, "marine", [0, 0]);
  const vulture = add(0, "vulture", [0, 1]);
  act(
    match,
    move(
      [
        [0, 0],
        [1, 0],
      ],
      { type: "ability" },
    ),
  );
  assert.throws(
    () => prepareStarcraftAction(match, move([[0, 1]], { type: "ability" })),
    /cannot perform/,
  );
  assert.equal(
    getAvailableSubActions(match, vulture.player, vulture, [0, 1], false).has(
      AvailableSubActions.Capture,
    ),
    false,
  );

  passRound(match);
  act(
    match,
    move([
      [1, 0],
      [0, 0],
    ]),
  );
  passRound(match);
  act(
    match,
    move(
      [
        [0, 0],
        [1, 0],
      ],
      { type: "ability" },
    ),
  );
  assert.ok("currentCapturePoints" in marine.data);
  assert.equal(marine.data.currentCapturePoints, 10);
});

void test("a surviving counterattacker fires at its remaining displayed HP", () => {
  const { add } = scenario();
  const immortal = add(0, "immortal", [0, 0]);
  const siegeTank = add(1, "siegeTank", [2, 0]);

  assert.deepEqual(getStarcraftCombatOutcome(immortal, [0, 0], siegeTank, 0, 0), {
    damage: 93,
    counterDamage: 5,
  });
  siegeTank.setAmmo(0);
  assert.deepEqual(getStarcraftCombatOutcome(immortal, [0, 0], siegeTank, 0, 0), {
    damage: 93,
    counterDamage: null,
  });
});
