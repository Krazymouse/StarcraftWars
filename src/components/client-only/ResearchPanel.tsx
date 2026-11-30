import { trpc } from "frontend/utils/trpc-client";
import { unitPropertiesMap } from "shared/match-logic/game-constants/unit-properties";
import type { Position } from "shared/schemas/position";
import { abilities } from "shared/starcraft/abilities";
import type { ResearchEffect } from "shared/starcraft/research";
import { getResearchOptions, ownsResearchLab } from "shared/starcraft/research-purchase";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";

function describeUpgrade(effect: ResearchEffect) {
  switch (effect.type) {
    case "slowOnInitiatedAttack":
      return `Marauder attacks limit the target to one passable tile on its next turn.`;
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

export function ResearchPanel({
  player,
  selectedLab,
  disabled,
}: {
  player: PlayerInMatchWrapper;
  selectedLab: Position | null;
  disabled: boolean;
}) {
  const { match } = player;
  const purchase = trpc.action.send.useMutation();
  const options = getResearchOptions(player);
  const lab =
    selectedLab !== null && ownsResearchLab(player, selectedLab)
      ? selectedLab
      : match.changeableTiles.find((tile) => tile.type === "lab" && player.owns(tile))?.position;
  const active =
    match.status === "playing" &&
    player.data.hasCurrentTurn === true &&
    player.data.status === "alive";

  return (
    <section
      aria-label="Research Lab"
      className="@mb-4 @w-full @max-w-xl @rounded @bg-bg-tertiary @p-4 @text-left"
    >
      <h2 className="@font-bold">Research Lab</h2>
      {lab === undefined ? (
        <p>Capture a Research Lab to buy upgrades.</p>
      ) : !active && match.status === "playing" ? (
        <p>Research is available on your turn.</p>
      ) : null}
      <ul className="@divide-y @divide-bg-secondary">
        {options.map(({ id, name, cost, effect, purchased }) => (
          <li key={id} className="@flex @items-center @justify-between @gap-4 @py-2">
            <div>
              <p className="@font-semibold">{name}</p>
              <p className="@text-sm">{describeUpgrade(effect)}</p>
            </div>
            {purchased ? (
              <span>Researched</span>
            ) : (
              <button
                className="btn @shrink-0"
                aria-label={`Research ${name} for ${cost} minerals`}
                disabled={
                  disabled ||
                  lab === undefined ||
                  !active ||
                  player.data.funds < cost ||
                  purchase.isLoading
                }
                onClick={() => {
                  if (lab !== undefined) {
                    purchase.mutate({
                      type: "research",
                      playerId: player.data.id,
                      matchId: match.id,
                      researchId: id,
                      position: lab,
                    });
                  }
                }}
              >
                {cost} minerals
              </button>
            )}
          </li>
        ))}
      </ul>
      {purchase.error !== null && <p role="alert">{purchase.error.message}</p>}
    </section>
  );
}
