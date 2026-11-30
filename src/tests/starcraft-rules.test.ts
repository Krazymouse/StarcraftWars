import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { abilities } from "../shared/starcraft/abilities";
import { commanders, powerMeterRules } from "../shared/starcraft/commanders";
import { getBaseDamage } from "../shared/starcraft/damage-matrix";
import { research } from "../shared/starcraft/research";
import { infantryMountainVisionBonus, properties, terrains } from "../shared/starcraft/terrain";
import {
  roster,
  unitBaseAttack,
  unitIds,
  unitMaxHP,
  units,
  type CommanderId,
} from "../shared/starcraft/unit-registry";

const gdd = readFileSync(new URL("../../docs/GDD.md", import.meta.url), "utf8");

function tableRows(section: number, headers: string[]) {
  const body = gdd.split(new RegExp(`^## ${section}\\. `, "m"))[1].split(/^## /m)[0];
  const rows = body
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
  const headerIndex = rows.findIndex((row) => headers.every((cell, index) => row[index] === cell));
  assert.ok(headerIndex >= 0, `Missing GDD table in section ${section}`);
  return rows.slice(headerIndex + 2);
}

void test("all 324 ordered matchups match the GDD and respect weapon targets", () => {
  const labels = "Mar Zea Fir Mau Dra Med HT Arc Vul ST Imm Rea Obs Vik Ban Phx BC Tem".split(" ");
  const ids = [
    "marine",
    "zealot",
    "firebat",
    "marauder",
    "dragoon",
    "medic",
    "highTemplar",
    "archon",
    "vulture",
    "siegeTank",
    "immortal",
    "reaver",
    "observer",
    "viking",
    "banshee",
    "phoenix",
    "battlecruiser",
    "tempest",
  ] as const;
  assert.deepEqual(unitIds, ids);
  const rows = tableRows(6, ["Atk ↓", ...labels]);
  assert.deepEqual(
    rows.map(([label]) => label),
    labels,
  );

  let legal = 0;
  let prohibited = 0;

  for (const [rowIndex, attacker] of ids.entries()) {
    const cells = rows[rowIndex].slice(1);
    assert.equal(cells.length, ids.length);

    for (const [columnIndex, defender] of ids.entries()) {
      const cell = cells[columnIndex];
      const damage = getBaseDamage(attacker, defender);
      assert.equal(damage, cell === "-" ? null : Number(cell), `${attacker} → ${defender}`);
      const targets = units[attacker].weapon?.targets;
      const defenderClass = units[defender].movementType === "air" ? "air" : "ground";
      assert.equal(damage !== null, targets === "both" || targets === defenderClass);

      if (damage === null) {
        prohibited++;
      } else {
        legal++;
      }
    }
  }

  assert.equal(legal, 198);
  assert.equal(prohibited, 126);
  assert.equal(getBaseDamage("firebat", "medic"), 110);
  assert.equal(getBaseDamage("phoenix", "observer"), 110);
  assert.equal(getBaseDamage("viking", "marine"), null);
  assert.equal(getBaseDamage("medic", "marine"), null);
  assert.equal(getBaseDamage("marine", "viking"), 20);
});

void test("unit stats, rosters, facilities and capture flags match the GDD", () => {
  const facilities = { F: "factory", A: "advancedFactory", P: "airport" } as const;
  const rosters: [CommanderId, number, number][] = [
    ["raynor", 4, 2850],
    ["artanis", 5, 3125],
  ];
  assert.equal(new Set(unitIds).size, 18);
  assert.equal(unitMaxHP, 100);
  assert.equal(unitBaseAttack, 100);

  for (const [commander, section, totalCost] of rosters) {
    const rows = tableRows(section, ["Unit"]);
    const orderedIds = rows.map(([name]) =>
      name.replace(/^./, (first) => first.toLowerCase()).replace(/ /g, ""),
    );
    const commanderRoster = roster(commander);
    assert.equal(commanderRoster.length, 9);
    assert.deepEqual([...commanderRoster].sort(), orderedIds.sort());
    assert.deepEqual(commanders[commander].production, commanderRoster);
    assert.equal(
      commanderRoster.reduce((total, id) => total + units[id].cost, 0),
      totalCost,
    );

    for (const [
      name,
      cost,
      facility,
      move,
      vision,
      defense,
      range,
      ammo,
      targets,
      capture,
    ] of rows) {
      const id = commanderRoster.find(
        (candidate) => candidate.toLowerCase() === name.replace(/ /g, "").toLowerCase(),
      );
      assert.ok(id, name);
      const definition = units[id];
      const [movement, movementType] = move.split(" ");
      const [min, max = min] = range.split("–");
      assert.equal(definition.cost, Number(cost), name);
      assert.equal(definition.facility, facilities[facility as keyof typeof facilities], name);
      assert.ok(roster(commander, definition.facility).includes(id), name);
      assert.equal(definition.movement, Number(movement), name);
      assert.equal(definition.movementType, movementType, name);
      assert.equal(definition.vision, Number(vision), name);
      assert.equal(definition.defense, Number(defense.replace("%", "")), name);
      assert.deepEqual(definition.range, range === "—" ? null : [Number(min), Number(max)], name);
      assert.equal(definition.ammo, ammo === "—" || ammo === "∞" ? null : Number(ammo), name);
      assert.equal(
        definition.weapon?.targets,
        targets === "Unarmed" ? undefined : targets.toLowerCase(),
        name,
      );
      assert.equal(definition.mobileAttack, range !== "—" && id !== "siegeTank", name);
      assert.equal(definition.capture, capture === "Yes", name);
    }
  }

  assert.deepEqual(roster("artanis", "advancedFactory"), [
    "archon",
    "immortal",
    "reaver",
    "observer",
  ]);
  assert.deepEqual(roster("artanis", "airport"), ["phoenix", "tempest"]);
  assert.equal(units.reaver.ammo, 3);
  assert.deepEqual(units.phoenix.range, [1, 1]);
});

void test("research and power IDs, owners, names and costs match the GDD", () => {
  const upgradeRows = tableRows(7, ["ID"]);
  assert.equal(Object.keys(research).length, 9);

  for (const [id, commander, name, cost] of upgradeRows) {
    assert.ok(Object.hasOwn(research, id), id);
    const upgrade = research[id as keyof typeof research];
    assert.equal(upgrade.name, name);
    assert.equal(upgrade.commander, commander.toLowerCase());
    assert.equal(upgrade.cost, Number(cost));
  }

  const powerRows = tableRows(3, ["Commander", "Power"]);
  assert.equal(powerRows.length, 4);

  for (const [commander, name, stars, initialCharge] of powerRows) {
    const { normalPower, superPower } = commanders[commander.toLowerCase() as CommanderId];
    const power = [normalPower, superPower].find((definition) => definition.name === name);
    assert.ok(power, name);
    assert.equal(power.stars, Number(stars));
    assert.equal(power.stars * powerMeterRules.initialChargePerStar, Number(initialCharge));
  }

  assert.deepEqual(research.R003.effect, { type: "range", unit: "dragoon", range: [1, 3] });
  assert.deepEqual(research.R023.effect, { type: "ammo", unit: "reaver", maximum: 6 });
  assert.equal(research.R013.effect.ability, "cloak");
  assert.equal(research.R025.effect.ability, "strafe");
});

void test("terrain and representative ability data preserve approved rules", () => {
  const terrainOrder = [
    "plains",
    "forest",
    "mountain",
    "road",
    "river",
    "deepWater",
    "barrier",
    "bridge",
    "property",
    "hq",
  ] as const;
  const approved = tableRows(2, ["Terrain"]);
  assert.equal(approved.length, terrainOrder.length);
  assert.deepEqual(Object.keys(terrains), terrainOrder);

  for (const [index, key] of terrainOrder.entries()) {
    const { movement, defenseStars } = terrains[key];
    const [, ...values] = approved[index];
    assert.deepEqual(
      [movement.infantry, movement.treads, movement.tires, movement.air, defenseStars],
      values.map((value) => (value === "—" ? null : Number(value))),
      key,
    );
  }

  assert.equal(infantryMountainVisionBonus, 2);
  assert.deepEqual(properties.airport, { income: 50, healing: "air" });
  assert.deepEqual(properties.crystal, { income: 0, healing: null });
  assert.deepEqual(units.banshee.energy, { max: 100, starting: 25, regeneration: 10 });
  assert.equal(units.observer.energy, undefined);
  assert.equal(abilities.heal.healing, 20);
  assert.equal(abilities.psionicStorm.friendlyFire, true);
  assert.equal(abilities.yamatoCannon.damage, 90);
  assert.equal(abilities.yamatoCannon.nonlethal, false);
  assert.equal(abilities.strafe.targets, "enemyAir");
});
