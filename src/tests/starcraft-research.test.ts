import assert from "node:assert/strict";
import test from "node:test";
import { starcraftBoardForTeam } from "server/routers/match/starcraft-view";
import { prepareStarcraftAction } from "shared/match-logic/events/action-to-event";
import { mainActionSchema } from "shared/schemas/action";
import type { Position } from "shared/schemas/position";
import { unitSchema } from "shared/schemas/unit";
import { canStarcraftAttack, getStarcraftForecast } from "shared/starcraft/combat";
import { resolveStarcraftAbility, resolveStarcraftStats } from "shared/starcraft/effective-stats";
import type { ResearchId } from "shared/starcraft/research";
import { getResearchOptions } from "shared/starcraft/research-purchase";
import { units } from "shared/starcraft/unit-registry";
import type { MatchWrapper } from "shared/wrappers/match";
import { UnitWrapper } from "shared/wrappers/unit";
import { act, apply, attack, move, passRound, scenario } from "./starcraft-scenario";

function buy(match: MatchWrapper, researchId: ResearchId, position: Position) {
  return act(match, { type: "research", researchId, position });
}

void test("Research requires an owned lab, the right commander, and funds; purchases survive losing the lab", () => {
  const { match, add } = scenario(false, [
    [[0, 0], { type: "lab", playerSlot: 0 }],
    [[1, 0], { type: "lab", playerSlot: 1 }],
    [[2, 0], { type: "lab", playerSlot: -1 }],
    [[3, 0], { type: "base", playerSlot: 0 }],
  ]);
  const raynor = match.getCurrentTurnPlayer();
  const medic = add(0, "medic", [0, 0]);
  raynor.data.funds = 1000;
  assert.deepEqual(
    getResearchOptions(raynor).map(({ id }) => id),
    ["R007", "R008", "R013", "R014"],
  );
  assert.deepEqual(
    getResearchOptions(match.getPlayerBySlot(1)!).map(({ id }) => id),
    ["R001", "R003", "R018", "R023", "R025"],
  );
  assert.throws(() => buy(match, "R001", [0, 0]), /unavailable to your commander/);

  for (const tile of [
    [1, 0],
    [2, 0],
    [3, 0],
    [99, 0],
  ] satisfies Position[]) {
    assert.throws(() => buy(match, "R008", tile), /Research Lab you own/);
  }

  assert.equal(
    mainActionSchema.safeParse({ type: "research", researchId: "R999", position: [0, 0] }).success,
    false,
  );
  assert.equal(medic.getStarcraftAbility("heal")?.type, "heal");

  const input = mainActionSchema.parse({
    type: "research",
    researchId: "R008",
    position: [0, 0],
    cost: 0,
    playerSlot: 1,
  });
  const event = act(match, input);
  assert.deepEqual(event, {
    type: "research",
    researchId: "R008",
    position: [0, 0],
    playerSlot: 0,
    cost: 250,
  });
  assert.equal(raynor.data.funds, 750);
  assert.equal(getResearchOptions(raynor).find(({ id }) => id === "R008")?.purchased, true);
  assert.throws(() => buy(match, "R008", [0, 0]), /already researched/);
  buy(match, "R013", [0, 0]);
  assert.throws(() => buy(match, "R014", [0, 0]), /Not enough minerals/);
  raynor.data.funds = 500;
  const lab = match.getTile([0, 0]);
  assert.equal(lab.type, "lab");
  lab.playerSlot = 1;
  assert.throws(() => buy(match, "R014", [0, 0]), /Research Lab you own/);
  assert.deepEqual(raynor.data.research, ["R008", "R013"]);
  const heal = medic.getStarcraftAbility("heal");
  assert.equal(heal?.type, "heal");
  assert.equal(heal.healing, 30);
  assert.equal(heal.energyCost, 25);
  assert.deepEqual(heal.range, [1, 2]);
});

void test("Charge, Singularity Charge and Scarab Capacity take effect immediately and on new builds", () => {
  const { match, add } = scenario(false, [
    [[0, 0], { type: "lab", playerSlot: 0 }],
    [[1, 0], { type: "port", playerSlot: 0 }],
    [[2, 0], { type: "port", playerSlot: 0 }],
    [[0, 1], { type: "base", playerSlot: 0 }],
  ]);
  const buyer = match.getCurrentTurnPlayer();
  buyer.data.coId = { name: "artanis", version: "starcraft-v1" };
  buyer.data.funds = 1500;
  const zealot = add(0, "zealot", [0, 3]);
  const dragoon = add(0, "dragoon", [2, 3]);
  const reaver = add(0, "reaver", [1, 0], { ammo: 2 });
  const otherZealot = add(1, "zealot", [0, 4]);
  const otherDragoon = add(1, "dragoon", [5, 3]);

  assert.equal(canStarcraftAttack(dragoon, [2, 3], otherDragoon), false);
  buy(match, "R001", [0, 0]);
  buy(match, "R003", [0, 0]);
  buy(match, "R023", [0, 0]);
  assert.equal(zealot.getMovementPoints(), 4);
  assert.equal(otherZealot.getMovementPoints(), 3);
  assert.deepEqual(dragoon.getAttackRange(), { minRange: 1, maxRange: 3 });
  assert.deepEqual(otherDragoon.getAttackRange(), { minRange: 1, maxRange: 2 });
  assert.equal(canStarcraftAttack(dragoon, [2, 2], otherDragoon), false);
  assert.equal(canStarcraftAttack(dragoon, [3, 4], otherDragoon), true);
  assert.equal(reaver.getAmmo(), 2);
  assert.equal(reaver.getMaxAmmo(), 6);
  act(match, { type: "build", unitType: "reaver", position: [2, 0] });
  act(match, { type: "build", unitType: "zealot", position: [0, 1] });
  assert.equal(match.getUnitOrThrow([2, 0]).getAmmo(), 6);
  assert.equal(match.getUnitOrThrow([0, 1]).getMovementPoints(), 4);
  passRound(match);
  assert.equal(reaver.getAmmo(), 6);
  assert.equal(units.reaver.ammo, 3);
});

void test("Energy upgrades affect new builds and regeneration without changing stored energy on purchase", () => {
  const { match, add } = scenario(false, [
    [[0, 0], { type: "lab", playerSlot: 0 }],
    [[0, 1], { type: "base", playerSlot: 0 }],
    [[1, 0], { type: "lab", playerSlot: 1 }],
    [[1, 1], { type: "base", playerSlot: 1 }],
  ]);
  const raynor = match.getCurrentTurnPlayer();
  const artanis = match.getPlayerBySlot(1)!;
  raynor.data.funds = artanis.data.funds = 1200;
  const medic = add(0, "medic", [0, 3], { energy: 93 });
  const banshee = add(0, "banshee", [0, 4]);
  Object.assign(banshee.data, { hidden: true });
  const templar = add(1, "highTemplar", [5, 3]);

  buy(match, "R014", [0, 0]);
  assert.equal(medic.getEnergy(), 93);
  assert.equal(banshee.getEnergy(), 25);
  assert.deepEqual(medic.getStarcraftStats()?.energy, {
    max: 100,
    starting: 100,
    regeneration: 15,
  });
  act(match, { type: "build", unitType: "medic", position: [0, 1] });
  assert.equal(match.getUnitOrThrow([0, 1]).getEnergy(), 100);

  // An event written before energy recovery was introduced replays without changing energy.
  apply(match, { type: "passTurn", turns: [{ newWeather: null }] });
  assert.equal(templar.getEnergy(), 50);
  buy(match, "R018", [1, 0]);
  assert.equal(templar.getEnergy(), 50);
  act(match, { type: "build", unitType: "highTemplar", position: [1, 1] });
  assert.equal(match.getUnitOrThrow([1, 1]).getEnergy(), 100);

  act(match, { type: "passTurn" });
  assert.equal(medic.getEnergy(), 100);
  assert.equal(banshee.getStarcraftStats()?.energy?.regeneration, 0);
  assert.equal(banshee.getEnergy(), 25);
  act(match, { type: "passTurn" });
  assert.equal(templar.getEnergy(), 65);
  assert.equal(units.medic.energy?.starting, 50);
  assert.equal(units.highTemplar.energy?.regeneration, 10);
});

void test("Ability resolution unlocks Cloak and Strafe only for the research owner's eligible units", () => {
  assert.equal(resolveStarcraftAbility("banshee", "cloak", []), undefined);
  assert.equal(resolveStarcraftAbility("phoenix", "strafe", []), undefined);
  assert.equal(resolveStarcraftAbility("banshee", "cloak", ["R013"])?.type, "toggleCloak");
  assert.equal(resolveStarcraftAbility("phoenix", "strafe", ["R025"])?.type, "pathDamage");
  assert.equal(resolveStarcraftAbility("viking", "cloak", ["R013"]), undefined);
  assert.equal(resolveStarcraftAbility("phoenix", "strafe", ["R013"]), undefined);
  assert.deepEqual(resolveStarcraftStats("banshee", ["R013"]).energy, units.banshee.energy);
});

void test("Concussive Shells use one passable tile, do not stack, and expire at the end of the target's turn", () => {
  const { match, add } = scenario(false, [
    [[0, 0], { type: "lab", playerSlot: 0 }],
    [[1, 0], { type: "forest" }],
    [[2, 0], { type: "forest" }],
    [[1, 1], { type: "pipe", variant: "right-left" }],
  ]);
  match.getCurrentTurnPlayer().data.funds = 250;
  add(0, "marauder", [0, 0]);
  add(0, "marauder", [1, 2]);
  const archon = add(1, "archon", [1, 0]);
  buy(match, "R007", [0, 0]);
  const hit = act(match, attack([[0, 0]], [1, 0]));
  assert.equal(hit.type, "move");
  assert.equal(hit.subEvent.type, "attack");
  assert.equal(hit.subEvent.starcraft?.concuss, true);
  act(match, attack([[1, 2]], [1, 0]));
  assert.equal(archon.getMovementPoints(), 1);
  assert.equal(resolveStarcraftStats("zealot", ["R001"], { concussed: true }).movement, 1);

  act(match, { type: "passTurn" });
  assert.equal(archon.data.isReady, true);
  assert.equal(archon.getMovementCost([2, 0]), 1);
  assert.equal(archon.getMovementCost([1, 1]), null);
  assert.throws(
    () =>
      prepareStarcraftAction(
        match,
        move([
          [1, 0],
          [2, 0],
          [3, 0],
        ]),
      ),
    /exceeds/,
  );
  act(
    match,
    move([
      [1, 0],
      [2, 0],
    ]),
  );
  assert.equal(archon.isConcussed(), true);
  act(match, { type: "passTurn" });
  assert.equal(archon.isConcussed(), false);
  assert.equal(archon.getMovementPoints(), 4);
});

void test("Marauder counterattacks never trigger Concussive Shells", () => {
  const { match, add } = scenario();
  const marauder = add(0, "marauder", [0, 0]);
  const dragoon = add(1, "dragoon", [2, 0]);
  marauder.player.data.research = ["R007"];
  act(match, { type: "passTurn" });
  const event = act(match, attack([[2, 0]], [0, 0]));
  assert.equal(event.type, "move");
  assert.equal(event.subEvent.type, "attack");
  assert.ok(event.subEvent.starcraft?.counterLuck !== undefined);
  assert.equal(event.subEvent.starcraft.concuss, undefined);
  assert.equal(dragoon.isConcussed(), false);
});

void test("Fog views share effective stats for visible units while omitting hidden targets and competitor research", () => {
  const { match, add } = scenario(true, [[[0, 0], { type: "mountain" }]]);
  const marine = add(0, "marine", [0, 0]);
  const enemy = add(1, "dragoon", [3, 0]);
  add(1, "dragoon", [7, 0]);
  enemy.player.data.research = ["R003"];
  const team = marine.player.team;
  const board = starcraftBoardForTeam(match, team);
  const visibleEnemy = board.units.find((unit) => unit.playerSlot === 1);
  assert.equal(board.units.filter((unit) => unit.playerSlot === 1).length, 1);
  const visible = unitSchema.parse(visibleEnemy);
  assert.equal(visible.type, "dragoon");
  assert.deepEqual(visible.observedStats?.range, [1, 3]);
  assert.equal("research" in visible, false);
  enemy.player.data.research = [];
  const opponentInClient = new UnitWrapper(visible, match);
  assert.deepEqual(opponentInClient.getAttackRange(), { minRange: 1, maxRange: 3 });
  // The server and the client can both use the observed range without a research list.
  assert.equal(
    getStarcraftForecast(opponentInClient, [3, 0], marine)?.attackerDamage.min !== undefined,
    true,
  );
});
