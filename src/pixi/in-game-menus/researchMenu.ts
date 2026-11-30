import type { Container } from "pixi.js";
import { unitPropertiesMap } from "shared/match-logic/game-constants/unit-properties";
import type { MainAction } from "shared/schemas/action";
import type { Position } from "shared/schemas/position";
import { abilities } from "shared/starcraft/abilities";
import { units } from "shared/starcraft/unit-registry";
import type { ResearchEffect } from "shared/starcraft/research";
import { getResearchOptions } from "shared/starcraft/research-purchase";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";
import { baseTileSize } from "../board-geometry";
import { onPrimaryTap } from "../interactiveTileFunctions";
import { createInGameMenu } from "./menuTemplate";
import { createSubActionMenuElement } from "./subActionMenu";

function describeUpgrade(effect: ResearchEffect) {
  switch (effect.type) {
    case "slowOnInitiatedAttack":
      return `When a ${unitPropertiesMap[effect.unit].displayName} initiates an attack, the target can move only ${effect.movement} passable tile on its next turn.`;
    case "heal": {
      const ability = abilities.heal;
      return `${unitPropertiesMap[ability.unit].displayName} heals ${effect.healing / 10} HP (up from ${ability.healing / 10}) at range ${effect.range.join("–")} (up from ${ability.range[1]} tile).`;
    }
    case "unlock": {
      const ability = abilities[effect.ability];
      const unit = unitPropertiesMap[ability.unit].displayName;
      return ability.type === "pathDamage"
        ? `${unit} unlocks ${ability.name}, dealing ${ability.damage / 10} nonlethal HP to enemy air within ${ability.radius} tile of its movement path. Cloaked targets are immune.`
        : ability.type === "toggleCloak"
          ? `${unit} unlocks ${ability.name} for ${ability.energyCost} energy, with ${ability.upkeep} energy upkeep per turn.`
          : `${unit} unlocks ${ability.name}.`;
    }
    case "energy": {
      const affected =
        effect.unit === undefined
          ? Object.entries(units)
              .filter(([, unit]) => unit.commander === "raynor" && unit.energy !== undefined)
              .map(([id]) => unitPropertiesMap[id as keyof typeof units].displayName)
              .join(", ")
          : unitPropertiesMap[effect.unit].displayName;
      return `${affected} recover ${effect.regenerationBonus} extra energy per turn. New units start at full energy.`;
    }
    case "movement":
      return `${unitPropertiesMap[effect.unit].displayName} movement increases to ${effect.movement}.`;
    case "range":
      return `${unitPropertiesMap[effect.unit].displayName} attack range increases to ${effect.range.join("–")}.`;
    case "ammo":
      return `${unitPropertiesMap[effect.unit].displayName} ammo capacity increases to ${effect.maximum}. New units start full.`;
  }
}

export function researchMenu(
  player: PlayerInMatchWrapper,
  position: Position,
  sendAction: (action: MainAction) => Promise<void>,
  setMenuHelp: (message: string | null) => void,
  selectOccupant?: () => void,
) {
  const rows: Container[] = [];
  const widthInTiles = 11;

  if (selectOccupant !== undefined) {
    const row = createSubActionMenuElement("UNIT ACTIONS", 0, widthInTiles);
    onPrimaryTap(row, selectOccupant);
    rows.push(row);
  }

  const active = player.data.status === "alive" && player.data.hasCurrentTurn === true;

  for (const { id, name, cost, effect, purchased } of getResearchOptions(player)) {
    const affordable = player.data.funds >= cost;
    const selectable = active && !purchased && affordable;
    const row = createSubActionMenuElement(name.toUpperCase(), rows.length, widthInTiles, {
      rightLabel: cost.toLocaleString(),
      state: purchased ? "purchased" : selectable ? undefined : "unavailable",
    });
    row.on("pointerenter", () => {
      const status = purchased ? "Researched. " : !affordable ? "Insufficient minerals. " : "";
      setMenuHelp(status + describeUpgrade(effect));
    });
    row.on("pointerleave", () => setMenuHelp(null));

    if (selectable) {
      onPrimaryTap(row, () => {
        setMenuHelp(null);
        void sendAction({ type: "research", position, researchId: id });
        row.parent.destroy({ children: true });
      });
    }

    rows.push(row);
  }

  return createInGameMenu(player.match, position, rows.length * baseTileSize, widthInTiles, rows);
}
