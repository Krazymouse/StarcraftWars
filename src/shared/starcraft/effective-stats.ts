import { abilities, type AbilityDefinition, type AbilityId } from "./abilities";
import { research, type ResearchEffect, type ResearchId } from "./research";
import { units, type StarcraftUnitId, type UnitDefinition } from "./unit-registry";

type UnitConditions = { concussed?: boolean; cloaked?: boolean };

function getUnitResearch(unit: StarcraftUnitId, purchased: readonly ResearchId[]) {
  const commander = units[unit].commander;
  return purchased.flatMap((id): ResearchEffect[] =>
    research[id].commander === commander ? [research[id].effect] : [],
  );
}

export function resolveStarcraftStats(
  id: StarcraftUnitId,
  purchased: readonly ResearchId[],
  { concussed, cloaked }: UnitConditions = {},
): UnitDefinition {
  const base = units[id];
  const stats = { ...base };

  for (const effect of getUnitResearch(id, purchased)) {
    if ("unit" in effect && effect.unit !== undefined && effect.unit !== id) {
      continue;
    }

    switch (effect.type) {
      case "movement":
        stats.movement = effect.movement;
        break;
      case "range":
        stats.range = effect.range;
        break;
      case "ammo":
        stats.ammo = effect.maximum;
        break;
      case "energy":
        if (base.energy !== undefined) {
          stats.energy = {
            ...base.energy,
            starting: base.energy.max,
            regeneration: base.energy.regeneration + effect.regenerationBonus,
          };
        }

        break;
    }
  }

  if (concussed === true) {
    stats.movement = research.R007.effect.movement;
  }

  if (cloaked === true && stats.energy !== undefined) {
    stats.energy = { ...stats.energy, regeneration: abilities.cloak.regenerationWhileCloaked };
  }

  return stats;
}

const researchLockedAbilities = new Set<AbilityId>(
  Object.values(research).flatMap(({ effect }) =>
    effect.type === "unlock" ? [effect.ability] : [],
  ),
);

export function resolveStarcraftAbility(
  unit: StarcraftUnitId,
  id: AbilityId,
  purchased: readonly ResearchId[],
): AbilityDefinition | undefined {
  const ability = abilities[id];

  if (ability.unit !== unit) {
    return undefined;
  }

  const effects = getUnitResearch(unit, purchased);

  if (
    researchLockedAbilities.has(id) &&
    !effects.some((effect) => effect.type === "unlock" && effect.ability === id)
  ) {
    return undefined;
  }

  const upgrade = effects.find((effect) => effect.type === "heal" && effect.ability === id);

  if (ability.type === "heal" && upgrade?.type === "heal") {
    return { ...ability, healing: upgrade.healing, range: upgrade.range };
  }

  return ability;
}
