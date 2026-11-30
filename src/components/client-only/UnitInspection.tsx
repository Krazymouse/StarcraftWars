import { getUnitSpriteKey } from "frontend/components/match/unit-sprites";
import type { LoadedSpriteSheet } from "pixi/load-spritesheet";
import { memo } from "react";
import type { TileType } from "shared/schemas/tile";
import { abilities, type AbilityId } from "shared/starcraft/abilities";
import { commanders } from "shared/starcraft/commanders";
import { getEffectiveStarcraftDefense } from "shared/starcraft/combat";
import { getStarcraftDefenseStars } from "shared/starcraft/map-tiles";
import {
  getStarcraftPower,
  getStarcraftPowerAttackBonus,
  getStarcraftPowerDefenseBonus,
} from "shared/starcraft/powers";
import { getResearchOptions } from "shared/starcraft/research-purchase";
import { unitBaseAttack, unitMaxHP } from "shared/starcraft/unit-registry";
import type { UnitWrapper } from "shared/wrappers/unit";
import { getUnitVisionRange } from "shared/wrappers/vision";
import styles from "./BattlefieldFrame.module.css";
import { battlefieldTileName } from "./BattlefieldHud";

const abilityIds = Object.keys(abilities) as AbilityId[];
const names: Record<string, string> = {
  biological: "Biological",
  mechanical: "Mechanical",
  psionic: "Psionic",
  terran: "Terran",
  protoss: "Protoss",
  infantry: "Infantry",
  treads: "Treads",
  tires: "Tires",
  air: "Air",
  boots: "Boots",
  foot: "Foot",
  sea: "Sea",
  lander: "Lander",
  pipe: "Pipe",
  ground: "Ground",
  both: "Ground and air",
};

export const UnitInspection = memo(function UnitInspection({
  unit,
  spriteSheets,
  onClose,
}: {
  unit: UnitWrapper;
  spriteSheets: LoadedSpriteSheet;
  onClose: () => void;
}) {
  const { player, match, data } = unit;
  const stats = unit.getStarcraftStats();
  const visibleStats = data.stats !== "hidden";
  const range = unit.getAttackRange();
  const ammo = unit.getMaxAmmo();
  const energy = unit.getEnergy();
  const army = spriteSheets[player.data.army];
  const sprite = army.animations[getUnitSpriteKey(data.type)][0];
  const scale = 2;
  const fields: [string, string | number][] = [
    ["Owner", player.data.name],
    [stats === undefined ? "Cost" : "Mineral cost", unit.getBuildCost().toLocaleString()],
    ["Movement", unit.getMovementPoints()],
    ["Traversal", names[unit.properties.movementType] ?? unit.properties.movementType],
    ["Vision", getUnitVisionRange(unit)],
    ["Capture", (stats?.capture ?? unit.isInfantryOrMech()) ? "Yes" : "No"],
  ];

  if (visibleStats) {
    fields.splice(1, 0, ["HP", `${unit.getHP() / 10} / ${unitMaxHP / 10}`]);
  }

  if (stats !== undefined) {
    const stars = stats.movementType === "air" ? 0 : getStarcraftDefenseStars(unit.getTile().type);
    const defense = getEffectiveStarcraftDefense(
      stats.defense + getStarcraftPowerDefenseBonus(player),
      stars,
      unit.getHP(),
    );
    fields.splice(1, 0, ["Race", names[commanders[stats.commander].race]]);
    fields.push(
      ["Classification", names[stats.classification]],
      ["Defense", `${defense}% on current terrain`],
    );

    if (stats.weapon !== null) {
      fields.push(
        ["Weapon", stats.weapon.name],
        ["Attack", `${unitBaseAttack + getStarcraftPowerAttackBonus(player)}%`],
        ["Targets", names[stats.weapon.targets]],
        ["Move and attack", stats.mobileAttack ? "Yes" : "No"],
      );
    }

    if (stats.energy !== undefined && energy !== null) {
      fields.push(
        ["Energy", `${energy} / ${stats.energy.max}`],
        ["Energy recovery", `${stats.energy.regeneration} / turn`],
      );
    }
  }

  if (range !== undefined) {
    fields.push(["Weapon range", `${range.minRange}–${range.maxRange}`]);
  }

  if (visibleStats && ammo !== null) {
    fields.push(["Ammunition", `${unit.getAmmo() ?? 0} / ${ammo}`]);
  }

  const unitAbilities = abilityIds.flatMap((id) => {
    const ability = unit.getStarcraftAbility(id);

    if (ability === undefined) {
      return [];
    }

    return [
      ability.type === "permanentCloak"
        ? `${ability.name} (passive)`
        : "upkeep" in ability
          ? `${ability.name} · ${ability.energyCost} energy, ${ability.upkeep}/turn while cloaked`
          : "energyCost" in ability
            ? `${ability.name} · ${ability.energyCost} energy · range ${ability.range.join("–")}`
            : ability.name,
    ];
  });
  const upgrades = getResearchOptions(player)
    .filter(({ effect, purchased }) => {
      if (!purchased) {
        return false;
      }

      if ("ability" in effect) {
        return abilities[effect.ability].unit === data.type;
      }

      return "unit" in effect ? effect.unit === data.type : stats?.energy !== undefined;
    })
    .map(({ name }) => name);
  const effects: string[] = [];

  if (stats !== undefined && unit.isStarcraftCloaked()) {
    effects.push("Cloaked");
  }

  if (unit.isConcussed()) {
    effects.push("Concussed");
  }

  if ("currentCapturePoints" in data && data.currentCapturePoints !== undefined) {
    effects.push("Capturing");
  }

  if (player.data.COPowerState !== "no-power") {
    const power = getStarcraftPower(player, player.data.COPowerState === "super-co-power");

    if (power !== undefined) {
      effects.push(power.name);
    }
  }

  const costs = new Map<TileType, number | null>();
  match.map.data.tiles.forEach((row, y) =>
    row.forEach((_, x) => {
      const position: [number, number] = [x, y];
      const { type } = match.getTile(position);

      if (!costs.has(type)) {
        costs.set(type, unit.getMovementCost(position));
      }
    }),
  );

  const sections: [string, string[]][] = [
    ["Abilities", unitAbilities],
    ["Research", upgrades],
    ["Status", effects],
  ];

  return (
    <aside className={styles.inspection} aria-label="Unit inspection">
      <div className={styles.inspectionTitle}>
        <span
          className={styles.inspectionSprite}
          aria-hidden="true"
          style={{
            width: sprite.frame.width * scale,
            height: sprite.frame.height * scale,
            backgroundImage: `url(/img/spriteSheet/${army.data.meta.image ?? ""})`,
            backgroundSize: `${sprite.baseTexture.width * scale}px ${sprite.baseTexture.height * scale}px`,
            backgroundPosition: `-${sprite.frame.x * scale}px -${sprite.frame.y * scale}px`,
          }}
        />
        <h2>{unit.properties.displayName}</h2>
        <button
          type="button"
          className={styles.command}
          onClick={onClose}
          aria-label="Close inspection"
        >
          Close
        </button>
      </div>
      <dl className={styles.stats}>
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {sections.map(([label, values]) =>
        values.length > 0 ? (
          <section key={label}>
            <h3>{label}</h3>
            <ul>
              {values.map((value) => (
                <li key={value}>{value}</li>
              ))}
            </ul>
          </section>
        ) : null,
      )}
      <section>
        <h3>Terrain movement costs</h3>
        <dl className={styles.stats}>
          {Array.from(costs, ([type, cost]) => (
            <div key={type}>
              <dt>{battlefieldTileName(type, match.isStarcraft())}</dt>
              <dd>{cost ?? "Blocked"}</dd>
            </div>
          ))}
        </dl>
      </section>
    </aside>
  );
});
