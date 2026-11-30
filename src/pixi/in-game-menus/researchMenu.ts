import type { Container } from "pixi.js";
import { unitPropertiesMap } from "shared/match-logic/game-constants/unit-properties";
import type { MainAction } from "shared/schemas/action";
import type { Position } from "shared/schemas/position";
import { abilities } from "shared/starcraft/abilities";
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
      return `${unitPropertiesMap[effect.unit].displayName} attacks limit the target to ${effect.movement} movement for its next turn.`;
    case "heal":
      return `Heal restores ${effect.healing / 10} HP at range ${effect.range.join("–")}.`;
    case "unlock":
      return `Unlocks ${abilities[effect.ability].name}.`;
    case "energy": {
      const affected =
        effect.unit === undefined
          ? "Raynor's energy units"
          : unitPropertiesMap[effect.unit].displayName;
      return `${affected} gain ${effect.regenerationBonus} energy regeneration. New units start at full energy.`;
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
      const status = purchased
        ? "Researched. "
        : !active
          ? "Available on your turn. "
          : !affordable
            ? "Insufficient minerals. "
            : "";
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
