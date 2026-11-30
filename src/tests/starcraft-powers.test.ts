import assert from "node:assert/strict";
import test from "node:test";
import { prepareStarcraftAction } from "shared/match-logic/events/action-to-event";
import type { Position } from "shared/schemas/position";
import { getStarcraftCombatOutcome } from "shared/starcraft/combat";
import { countTeamCrystals } from "shared/starcraft/crystals";
import {
  getStarcraftPower,
  getStarcraftPowerAttackBonus,
  getStarcraftPowerDefenseBonus,
} from "shared/starcraft/powers";
import { act, apply, attack, move, passRound, scenario } from "./starcraft-scenario";

const passTurn = { type: "passTurn" } as const;
const normalPower = { type: "coPower", isSuper: false } as const;
const superPower = { type: "coPower", isSuper: true } as const;
const capture = { type: "ability" } as const;

void test("the shared meter adds actual attack and counter losses while older events keep their original charge", () => {
  const setup = () => {
    const { match, add } = scenario();
    const marine = add(0, "marine", [1, 1]);
    const dragoon = add(1, "dragoon", [3, 1]);
    marine.player.data.powerMeter = 100;
    dragoon.player.data.powerMeter = 50;
    return { match, marine, dragoon };
  };

  const { match, marine, dragoon } = setup();
  const event = act(match, attack([[1, 1]], [3, 1]));

  assert.ok(event.type === "move" && event.subEvent.type === "attack");
  const counterLoss = (100 - marine.getHP()) * 0.5;
  const openingLoss = (100 - dragoon.getHP()) * 1.75;
  assert.ok(counterLoss > 0 && openingLoss > 0);
  assert.equal(marine.player.data.powerMeter, 100 + openingLoss / 2 + counterLoss);
  assert.equal(dragoon.player.data.powerMeter, 50 + openingLoss + counterLoss / 2);

  const replay = setup();
  apply(replay.match, event);
  assert.equal(replay.marine.player.data.powerMeter, marine.player.data.powerMeter);
  assert.equal(replay.dragoon.player.data.powerMeter, dragoon.player.data.powerMeter);

  const legacy = setup();
  const legacyAttack = structuredClone(event.subEvent);
  delete legacyAttack.starcraft?.chargeMeter;
  apply(legacy.match, { ...event, subEvent: legacyAttack });
  assert.equal(legacy.marine.player.data.powerMeter, 100);
  assert.equal(legacy.dragoon.player.data.powerMeter, 50);
});

void test("power activation retains surplus, locks charge during the power, and raises both costs to the cap", () => {
  const { match } = scenario();
  const raynor = match.getCurrentTurnPlayer();

  assert.throws(() => prepareStarcraftAction(match, normalPower), /Not enough power charge/);

  for (const starCost of [450, 540, 630, 720, 810, 900, 900]) {
    assert.equal(getStarcraftPower(raynor, false)?.cost, starCost * 4);
    assert.equal(getStarcraftPower(raynor, true)?.cost, starCost * 6);
    raynor.gainPowerCharge(10000);
    assert.equal(raynor.data.powerMeter, starCost * 6);
    act(match, normalPower);
    raynor.gainPowerCharge(1000);
    assert.equal(raynor.data.powerMeter, starCost * 2);
    assert.throws(() => prepareStarcraftAction(match, superPower), /unavailable/);
    act(match, passTurn);
    assert.equal(raynor.data.COPowerState, "co-power");
    act(match, passTurn);
    assert.equal(raynor.data.COPowerState, "no-power");
  }
});

void test("Stimpack refreshes capturing and newly built units at a fixed HP cost", () => {
  const { match, add } = scenario(false, [
    [[0, 0], { type: "base", playerSlot: 0 }],
    [[2, 1], { type: "crystal", playerSlot: -1 }],
  ]);
  const raynor = match.getCurrentTurnPlayer();
  raynor.data.funds = 100;
  raynor.data.powerMeter = 1800;
  const marine = add(0, "marine", [1, 1]);
  const wounded = add(0, "marauder", [0, 1], { hp: 20 });
  const medic = add(0, "medic", [0, 2], { hp: 40 });
  wounded.data.isReady = false;
  medic.data.isReady = false;
  act(
    match,
    move(
      [
        [1, 1],
        [2, 1],
      ],
      capture,
    ),
  );
  act(match, { type: "build", unitType: "firebat", position: [0, 0] });

  act(match, normalPower);
  assert.equal(marine.getHP(), 80);
  assert.equal(marine.data.isReady, true);
  assert.equal(match.getUnitOrThrow([0, 0]).getHP(), 80);
  assert.equal(match.getUnitOrThrow([0, 0]).data.isReady, true);
  assert.equal(wounded.getHP(), 20);
  assert.equal(wounded.data.isReady, false);
  assert.equal(medic.getHP(), 40);
  assert.equal(medic.data.isReady, false);
  assert.equal(raynor.data.powerMeter, 0);
  const recapture = act(match, move([[2, 1]], capture));
  assert.ok(recapture.type === "move" && recapture.subEvent.type === "ability");
  assert.equal(recapture.subEvent.starcraftCapture?.remaining, 2);
});

void test("unit abilities award only enemy damage and use HP actually lost after the nonlethal floor", () => {
  const { match, add } = scenario();
  const target = add(0, "marine", [2, 3], { hp: 11 });
  const templar = add(1, "highTemplar", [3, 2]);
  const ally = add(1, "zealot", [3, 4]);
  act(match, passTurn);
  act(
    match,
    move([[3, 2]], { type: "starcraftAbility", abilityId: "psionicStorm", target: [3, 3] }),
  );
  assert.equal(target.getHP(), 1);
  assert.equal(templar.getHP(), 80);
  assert.equal(ally.getHP(), 80);
  assert.equal(target.player.data.powerMeter, 5);
  assert.equal(templar.player.data.powerMeter, 2.5);
});

void test("Orbital Strike hits enemies in a fog cross without killing, counterfire, or meter gain", () => {
  const { match, add } = scenario(true, [], [0, 1, 1]);
  const cruiser = add(0, "battlecruiser", [9, 4]);
  const banshee = add(0, "banshee", [9, 3], { hp: 8 });
  banshee.setStarcraftCloaked(true);
  const marine = add(0, "marine", [8, 4]);
  const diagonal = add(0, "marine", [8, 3]);
  const friendly = add(1, "phoenix", [10, 4]);
  const allied = add(2, "zealot", [9, 5]);
  act(match, passTurn);
  const artanis = match.getCurrentTurnPlayer();
  artanis.data.powerMeter = 2450;
  assert.equal(artanis.team.canSeeStarcraftUnit(banshee), false);
  assert.throws(() => prepareStarcraftAction(match, normalPower), /Choose an Orbital Strike/);
  assert.throws(
    () => prepareStarcraftAction(match, { ...normalPower, target: [12, 4] }),
    /Choose an Orbital Strike/,
  );
  const event = act(match, { ...normalPower, target: [9, 4] });
  assert.equal(event.type, "coPower");
  assert.deepEqual(
    [cruiser, banshee, marine, diagonal, friendly, allied].map((unit) => unit.getHP()),
    [70, 1, 70, 100, 100, 100],
  );
  assert.equal(artanis.data.powerMeter, 200);
  assert.equal(cruiser.player.data.powerMeter, 0);
});

void test("Orbital Command scans before deployment, respects cloak and cap, and replays recorded positions", () => {
  const setup = () => {
    const { match, add } = scenario(true, [
      [[8, 3], { type: "sea" }],
      [[8, 4], { type: "forest" }],
    ]);
    add(0, "marine", [0, 0]);
    add(1, "tempest", [2, 3], { hp: 10 });
    const hidden = add(1, "observer", [6, 3]);
    const forestEnemy = add(1, "archon", [8, 4]);
    match.rules.unitCapPerPlayer = 3;
    const raynor = match.getCurrentTurnPlayer();
    raynor.data.powerMeter = 2700;
    return { match, raynor, hidden, forestEnemy };
  };

  const { match, raynor, hidden, forestEnemy } = setup();
  assert.equal(raynor.team.canSeeStarcraftUnit(forestEnemy), false);
  assert.equal(raynor.team.isPositionVisible([7, 3]), false);
  assert.throws(
    () => prepareStarcraftAction(match, { type: "starcraftDeploy", target: [0, 0] }),
    /No Orbital Command deployment/,
  );
  const scan = act(match, superPower);
  assert.deepEqual(raynor.data.starcraftScan, {
    center: [7, 3],
    sideLength: 3,
    awaitingDeployment: true,
  });
  assert.equal(raynor.team.canSeeStarcraftUnit(forestEnemy), true);
  assert.equal(raynor.team.canSeeStarcraftUnit(hidden), false);
  assert.throws(() => prepareStarcraftAction(match, passTurn), /pending Orbital Command/);
  assert.throws(
    () => prepareStarcraftAction(match, { type: "starcraftDeploy", target: [11, 5] }),
    /visible deployment center/,
  );
  const deployment = act(match, { type: "starcraftDeploy", target: [7, 3] });
  assert.ok(deployment.type === "starcraftDeploy");
  assert.deepEqual(deployment.positions, [
    [7, 3],
    [7, 4],
  ]);
  assert.equal(raynor.data.funds, 0);
  assert.equal(raynor.data.powerMeter, 0);
  assert.equal(match.getUnitOrThrow([7, 3]).data.isReady, true);
  assert.throws(
    () => prepareStarcraftAction(match, { type: "starcraftDeploy" }),
    /No Orbital Command deployment/,
  );

  const rebuilt = setup();
  apply(rebuilt.match, scan);
  apply(rebuilt.match, deployment);
  assert.deepEqual(
    rebuilt.raynor.getUnits().map(({ data }) => data),
    raynor.getUnits().map(({ data }) => data),
  );
  passRound(match);
  assert.equal(raynor.team.isWithinStarcraftScan([8, 4]), false);
  assert.equal(raynor.getUnits().length, 3);

  const skipped = setup();
  apply(skipped.match, scan);
  act(skipped.match, { type: "starcraftDeploy" });
  assert.equal(skipped.raynor.getUnits().length, 1);
  assert.equal(skipped.raynor.data.starcraftScan?.awaitingDeployment, false);
});

void test("Shield Overcharge stacks with owner bonuses, respects the defense cap, and expires on the owner turn", () => {
  const { match, add } = scenario(false, [[[2, 1], { type: "hq", playerSlot: 1 }]], [0, 1, 1]);
  const cruiser = add(0, "battlecruiser", [1, 1]);
  const archon = add(1, "archon", [2, 1]);
  const allied = add(2, "zealot", [3, 1]).player;
  allied.data.coId = { ...cruiser.player.data.coId };
  act(match, passTurn);
  archon.player.data.powerMeter = 3600;
  act(match, superPower);
  assert.equal(getStarcraftPowerAttackBonus(archon.player), 10);
  assert.equal(getStarcraftPowerDefenseBonus(archon.player), 40);
  assert.equal(getStarcraftPowerDefenseBonus(allied), 30);
  assert.equal(getStarcraftPowerDefenseBonus(cruiser.player), 0);
  assert.equal(getStarcraftCombatOutcome(cruiser, [1, 1], archon, 0, 0)?.damage, 7);

  act(match, passTurn);
  allied.data.powerMeter = 1800;
  act(match, normalPower);
  assert.equal(getStarcraftPowerDefenseBonus(allied), 40);
  act(match, passTurn);
  const attackEvent = act(match, attack([[1, 1]], [2, 1]));
  assert.equal(attackEvent.type, "move");
  assert.equal(archon.player.data.powerMeter, 0);
  assert.ok(cruiser.player.data.powerMeter > 0);
  act(match, passTurn);
  assert.equal(getStarcraftPowerDefenseBonus(archon.player), 0);
  assert.equal(getStarcraftPowerDefenseBonus(allied), 10);
});

void test("Crystal ownership aggregates allies and is checked only when their team receives a turn", () => {
  const { match, add } = scenario(
    false,
    [
      [[2, 1], { type: "crystal", playerSlot: 0 }],
      [[3, 1], { type: "crystal", playerSlot: 2 }],
      [[4, 1], { type: "crystal", playerSlot: -1 }],
    ],
    [0, 1, 0],
  );
  const capturer = add(0, "marine", [4, 1]);
  const enemy = add(1, "zealot", [6, 1]);
  Object.assign(capturer.data, { currentCapturePoints: 10 });
  assert.equal(capturer.player.getFundsPerTurn(), 0);
  act(match, move([[4, 1]], capture));
  assert.equal(countTeamCrystals(capturer.player.team), 3);
  assert.equal(match.status, "playing");
  act(match, passTurn);
  assert.equal(match.status, "playing");
  const victory = act(match, passTurn);
  assert.ok(victory.type === "passTurn" && victory.turns[0].starcraftCrystalVictory);
  assert.equal(match.status, "finished");
  assert.equal(enemy.player.data.status, "crystals-lost");
  assert.equal(match.getUnit([6, 1]), enemy);
  assert.equal(match.getCurrentTurnPlayer().data.slot, 2);
});

void test("a recapture before the other team starts its next turn prevents Crystal victory", () => {
  const crystals: Position[] = [
    [2, 1],
    [3, 1],
    [4, 1],
  ];
  const { match, add } = scenario(
    false,
    crystals.map((position) => [position, { type: "crystal", playerSlot: 0 }]),
  );
  const raynor = match.getCurrentTurnPlayer();
  const marine = add(0, "marine", [2, 1], { hp: 51 });
  raynor.data.funds = 500;
  const zealot = add(1, "zealot", [4, 1]);
  Object.assign(zealot.data, { currentCapturePoints: 10 });
  act(match, passTurn);
  act(match, move([[4, 1]], capture));
  act(match, passTurn);
  assert.equal(match.status, "playing");
  assert.equal(countTeamCrystals(raynor.team), 2);
  assert.equal(marine.getHP(), 51);
  assert.equal(raynor.data.funds, 500);
});

void test("a counterattack eliminating the active player records a Crystal victory on the automatic handoff", () => {
  const crystals: Position[] = [
    [2, 1],
    [3, 1],
    [4, 1],
  ];
  const { match, add } = scenario(
    false,
    crystals.map((position) => [position, { type: "crystal", playerSlot: 1 }]),
    [0, 1, 2],
  );
  const marine = add(0, "marine", [0, 0], { hp: 1 });
  const archon = add(1, "archon", [1, 0]);
  const third = add(2, "zealot", [9, 1]);
  const battle = act(match, attack([[0, 0]], [1, 0]));
  assert.ok(battle.type === "move" && battle.subEvent.type === "attack");
  assert.equal(battle.subEvent.starcraft?.handoff?.starcraftCrystalVictory, true);
  assert.equal(marine.player.data.status, "routed");
  assert.equal(archon.player.data.status, "alive");
  assert.equal(third.player.data.status, "crystals-lost");
  assert.equal(match.status, "finished");
});
