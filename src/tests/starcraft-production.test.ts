import type { WWMap } from "@prisma/client";
import { getUnitSpriteKey } from "frontend/components/match/unit-sprites";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  prepareStarcraftAction,
  validateMainActionAndToEvent,
} from "shared/match-logic/events/action-to-event";
import { applyMainEventToMatch } from "shared/match-logic/events/apply-event-to-match";
import { createMatchStartEvent } from "shared/match-logic/events/handlers/match-start";
import { getBuildOptions } from "shared/match-logic/production";
import { mainActionSchema, type BuildAction } from "shared/schemas/action";
import { armySchema } from "shared/schemas/army";
import { starcraftRuleset } from "shared/schemas/game-version";
import type { Position } from "shared/schemas/position";
import { spritesheetDataSchema } from "shared/schemas/spritesheet-data";
import type { PropertyTile } from "shared/schemas/tile";
import { unitSchema } from "shared/schemas/unit";
import { type StarcraftUnitId } from "shared/starcraft/unit-registry";
import type { ChangeableTile, PlayerInMatch } from "shared/types/server-match-state";
import { MatchWrapper } from "shared/wrappers/match";
import { UnitWrapper } from "shared/wrappers/unit";

const slots = [0, 1];
const properties = ["base", "port", "airport", "hq", "lab", "city", "commtower"] as const;
const map: WWMap = {
  id: "production-map",
  createdAt: new Date(0),
  name: "Production",
  numberOfPlayers: 2,
  predeployedUnits: [],
  tiles: slots.map((playerSlot) => [
    ...properties.map((type): PropertyTile => ({ type, playerSlot })),
    { type: "plain", variant: "normal" },
  ]),
};

function createMatch(isStarcraft = true) {
  const changeableTiles = slots.flatMap((playerSlot) =>
    properties.map((type, x): ChangeableTile => ({ type, playerSlot, position: [x, playerSlot] })),
  );
  const players = slots.map(
    (slot): PlayerInMatch => ({
      id: `player-${slot}`,
      name: `Player ${slot}`,
      slot,
      hasCurrentTurn: slot === 0,
      coId: isStarcraft
        ? { name: slot === 0 ? "raynor" : "artanis", version: starcraftRuleset }
        : { name: "colin", version: "AW2" },
      army: slot === 0 ? "blue-moon" : "orange-star",
      funds: 10000,
      status: "alive",
      powerMeter: 0,
      timesPowerUsed: 0,
      COPowerState: "no-power",
    }),
  );
  return new MatchWrapper(
    "production",
    "standard",
    changeableTiles,
    {
      ruleset: isStarcraft ? starcraftRuleset : undefined,
      fundsPerProperty: 50,
      teamMapping: [0, 1],
      unitCapPerPlayer: 50,
      fogOfWar: false,
      bannedUnitTypes: [],
      labUnitTypes: [],
      captureLimit: 50,
      dayLimit: 50,
      weatherSetting: "clear",
    },
    "playing",
    map,
    players,
    [],
    UnitWrapper,
    0,
  );
}

function build(match: MatchWrapper, unitType: BuildAction["unitType"], position: Position) {
  const event = validateMainActionAndToEvent(match, { type: "build", unitType, position });
  assert.equal(event.type, "build");
  applyMainEventToMatch(match, event);
  return event;
}

function pass(match: MatchWrapper) {
  applyMainEventToMatch(match, validateMainActionAndToEvent(match, { type: "passTurn" }));
}

void test("both rosters expose and build all nine units at the approved facilities", () => {
  const expected = [
    [
      [
        ["marine", 50],
        ["firebat", 100],
        ["medic", 100],
        ["marauder", 150],
      ],
      [
        ["vulture", 200],
        ["siegeTank", 400],
      ],
      [
        ["viking", 400],
        ["banshee", 450],
        ["battlecruiser", 1000],
      ],
    ],
    [
      [
        ["zealot", 100],
        ["dragoon", 175],
        ["highTemplar", 250],
      ],
      [
        ["observer", 150],
        ["reaver", 350],
        ["immortal", 400],
        ["archon", 500],
      ],
      [
        ["phoenix", 350],
        ["tempest", 850],
      ],
    ],
  ] as const;

  for (const [slot, facilities] of expected.entries()) {
    for (const [column, units] of facilities.entries()) {
      const optionsMatch = createMatch();

      if (slot === 1) {
        pass(optionsMatch);
      }

      const position: Position = [column, slot];
      const options = getBuildOptions(optionsMatch.getCurrentTurnPlayer(), position);
      assert.deepEqual(
        options.map(({ unitType, cost }) => [unitType, cost]),
        units,
      );
      assert.ok(options.every((option) => option.selectable));

      for (const [unitType, cost] of units) {
        const match = createMatch();

        if (slot === 1) {
          pass(match);
        }

        const player = match.getCurrentTurnPlayer();
        const before = player.data.funds;
        const event = build(match, unitType, position);
        const unit = match.getUnitOrThrow(position);
        assert.equal(event.cost, cost);
        assert.equal(player.data.funds, before - cost);
        assert.equal(unit.data.type, unitType);
        assert.equal(unit.data.playerSlot, slot);
        assert.equal(unit.data.isReady, false);
        assert.equal(unit.getFuel(), null);
        assert.equal(unit.isTransport(), false);
        assert.deepEqual(unitSchema.parse(JSON.parse(JSON.stringify(unit.data))), unit.data);
      }
    }
  }
});

void test("build validation enforces the ruleset, active match, price, facility and tile ownership", () => {
  const match = createMatch();
  const player = match.getCurrentTurnPlayer();

  match.status = "setup";
  assert.throws(() => build(match, "marine", [0, 0]), /match must be playing/);
  match.status = "playing";

  assert.throws(() => build(match, "observer", [1, 0]), /unavailable/);
  assert.throws(() => build(match, "infantry", [0, 0]), /unavailable/);
  assert.throws(() => build(match, "siegeTank", [0, 0]), /unavailable/);
  assert.throws(() => build(match, "marine", [0, 1]), /don't own/);
  assert.throws(() => build(match, "marine", [7, 0]), /don't own/);
  assert.throws(() => build(match, "marine", [99, 0]), /outside the map/);

  match.rules.bannedUnitTypes.push("marine");
  assert.throws(() => build(match, "marine", [0, 0]), /unavailable/);
  match.rules.bannedUnitTypes.pop();

  player.data.funds = 49;
  assert.equal(getBuildOptions(player, [0, 0])[0].selectable, false);
  assert.throws(() => build(match, "marine", [0, 0]), /enough funds/);
  assert.equal(match.units.length, 0);
  assert.equal(player.data.funds, 49);

  player.data.funds = 500;
  const forged = mainActionSchema.parse({
    type: "build",
    unitType: "marine",
    position: [0, 0],
    cost: 1,
  });
  const legitimate = validateMainActionAndToEvent(match, forged);
  assert.equal(legitimate.type, "build");
  assert.equal(legitimate.cost, 50);
  applyMainEventToMatch(match, legitimate);
  assert.throws(() => build(match, "medic", [0, 0]), /occupied/);
  assert.equal(getBuildOptions(player, [0, 0]).length, 0);

  match.rules.unitCapPerPlayer = 1;
  assert.ok(getBuildOptions(player, [1, 0]).every(({ selectable }) => !selectable));
  assert.throws(() => build(match, "vulture", [1, 0]), /Unit cap/);
  assert.equal(player.data.funds, 450);
});

void test("first-turn income and readiness can be replayed and built units can clear facilities", () => {
  const match = createMatch();
  const raynor = match.getCurrentTurnPlayer();
  const artanis = match.getPlayerBySlot(1)!;
  raynor.data.funds = 0;
  artanis.data.funds = 0;
  applyMainEventToMatch(match, createMatchStartEvent(match));
  assert.equal(raynor.data.funds, 300);
  assert.equal(artanis.data.funds, 0);

  build(match, "medic", [0, 0]);
  const medic = match.getUnitOrThrow([0, 0]);
  assert.equal(medic.getEnergy(), 50);
  assert.equal(medic.getAmmo(), null);
  const waitAndMove = {
    type: "move",
    path: [
      [0, 0],
      [1, 0],
    ],
    subAction: { type: "wait" },
  } as const;
  const move = mainActionSchema.parse(waitAndMove);
  assert.throws(() => validateMainActionAndToEvent(match, move), /waited unit/);

  pass(match);
  assert.equal(artanis.data.funds, 300);
  assert.equal(medic.data.isReady, false);
  assert.throws(() => build(match, "observer", [2, 1]), /unavailable/);
  build(match, "observer", [1, 1]);
  assert.equal(match.getUnitOrThrow([1, 1]).properties.movementType, "air");

  pass(match);
  assert.equal(medic.data.isReady, true);
  assert.throws(
    () =>
      validateMainActionAndToEvent(match, {
        type: "move",
        path: [
          [0, 0],
          [3, 0],
        ],
        subAction: { type: "wait" },
      }),
    /Invalid movement path/,
  );
  assert.throws(
    () =>
      prepareStarcraftAction(match, {
        type: "move",
        path: [[0, 0]],
        subAction: { type: "attack", defenderPosition: [1, 0] },
      }),
    /Cannot attack that target/,
  );
  applyMainEventToMatch(match, validateMainActionAndToEvent(match, move));
  assert.equal(match.getUnit([0, 0]), undefined);
  assert.equal(match.getUnit([1, 0]), medic);
  assert.equal(medic.data.isReady, false);
  assert.equal(medic.getEnergy(), 50);
  build(match, "marine", [0, 0]);
});

void test("legacy replays still debit base costs while new Advance Wars purchases record their price", () => {
  const legacy = createMatch(false);

  const player = legacy.getCurrentTurnPlayer();
  applyMainEventToMatch(legacy, { type: "build", unitType: "infantry", position: [0, 0] });
  assert.equal(player.data.funds, 9000);
  assert.equal(legacy.getUnitOrThrow([0, 0]).getFuel(), 99);

  assert.throws(() => build(legacy, "marine", [1, 0]), /unavailable/);
  player.data.funds = 16000;
  const event = build(legacy, "sub", [1, 0]);
  assert.equal(event.cost, 16000);
  assert.equal(player.data.funds, 0);
  assert.deepEqual(legacy.getUnitOrThrow([1, 0]).data.stats, { hp: 100, fuel: 60, ammo: 6 });
});

void test("every StarCraft placeholder resolves to the approved animation for every player color", () => {
  const expected = {
    marine: "infantry",
    marauder: "mech",
    firebat: "antiAir",
    medic: "apc",
    vulture: "recon",
    siegeTank: "rocket",
    viking: "fighter",
    banshee: "battleCopter",
    battlecruiser: "bomber",
    zealot: "infantry",
    dragoon: "tank",
    highTemplar: "mech",
    archon: "megaTank",
    immortal: "neoTank",
    reaver: "artillery",
    observer: "transportCopter",
    phoenix: "fighter",
    tempest: "stealth",
  } as const;

  for (const color of armySchema.options) {
    const file = new URL(`../../public/img/spriteSheet/${color}.json`, import.meta.url);
    const atlas = spritesheetDataSchema.parse(JSON.parse(readFileSync(file, "utf8")));

    for (const [type, animation] of Object.entries(expected)) {
      assert.equal(getUnitSpriteKey(type as StarcraftUnitId), animation);
      assert.ok(atlas.animations?.[animation]?.length, `${color} ${animation}`);
    }
  }
});
