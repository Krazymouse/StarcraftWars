"use client";
import { trpc } from "frontend/utils/trpc-client";
import type { LoadedSpriteSheet } from "pixi/load-spritesheet";
import { useCallback, useState } from "react";
import { applyAbilityEvent } from "shared/match-logic/events/handlers/ability";
import { applyEmittableAttackEvent } from "shared/match-logic/events/handlers/attack/applyAttackEvent";
import { applyBuildEvent } from "shared/match-logic/events/handlers/build";
import { applyMoveEvent } from "shared/match-logic/events/handlers/move";
import { applyPassTurnEvent } from "shared/match-logic/events/handlers/passTurn";
import type { Position } from "shared/schemas/position";
import { countTeamCrystals, crystalVictoryCount } from "shared/starcraft/crystals";
import { getStarcraftPower } from "shared/starcraft/powers";
import type { MatchWrapper } from "shared/wrappers/match";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";
import type { FrontendUnit } from "../../frontend/components/match/FrontendUnit";
import type { ChangeableTileWithSprite } from "../../frontend/components/match/types";
import { ResearchPanel } from "./ResearchPanel";
import { usePixi } from "./use-pixi";

type Props = {
  match: MatchWrapper<ChangeableTileWithSprite, FrontendUnit>;
  player: PlayerInMatchWrapper;
  spriteSheets: LoadedSpriteSheet;
  refreshMatch: () => void;
};

export const baseTileSize = 16;
export const renderMultiplier = 2;
export const renderedTileSize = baseTileSize * renderMultiplier;
export const mapBorder = baseTileSize / 2;

export function MatchRenderer({ match, player, spriteSheets, refreshMatch }: Props) {
  const [eventTrigger, setEventTrigger] = useState(0);
  const [researchOpen, setResearchOpen] = useState(false);
  const [selectedLab, setSelectedLab] = useState<Position | null>(null);
  const [selectingStrike, setSelectingStrike] = useState(false);
  const clearStrikeTarget = useCallback(() => setSelectingStrike(false), []);
  const openResearchLab = useCallback((position: Position) => {
    setSelectedLab(position);
    setResearchOpen(true);
  }, []);
  const isPlayerTurn =
    match.status === "playing" && match.getCurrentTurnPlayer().data.id === player.data.id;
  const awaitingDeployment = isPlayerTurn && player.data.starcraftScan?.awaitingDeployment === true;
  const powerTargetMode = awaitingDeployment
    ? "deployment"
    : isPlayerTurn && selectingStrike
      ? "strike"
      : null;
  const starcraft = match.isStarcraft();
  const hasCrystals = starcraft && match.changeableTiles.some((tile) => tile.type === "crystal");
  const hasActivePower = player.data.COPowerState !== "no-power";
  const activePower = hasActivePower
    ? getStarcraftPower(player, player.data.COPowerState === "super-co-power")
    : undefined;

  const turnLabel =
    match.isStarcraft() && match.status === "finished"
      ? player.team.players.some(({ data }) => data.status === "alive")
        ? "Victory"
        : "Defeat"
      : isPlayerTurn
        ? "Pass Turn"
        : "Not your turn";
  const { pixiHostRef, actionError } = usePixi(
    match,
    spriteSheets,
    player,
    eventTrigger,
    openResearchLab,
    powerTargetMode,
    clearStrikeTarget,
  );

  const passTurnMutation = trpc.action.send.useMutation();
  const powerMutation = trpc.action.send.useMutation();
  const actionInput = { playerId: player.data.id, matchId: match.id };
  const errorMessage =
    actionError ?? powerMutation.error?.message ?? passTurnMutation.error?.message;

  trpc.action.onEvent.useSubscription(
    {
      playerId: player.data.id,
      matchId: match.id,
    },
    {
      onStarted() {
        if (match.isStarcraft()) {
          refreshMatch();
        }
      },
      onData(event) {
        if (event.type === "starcraft-state-changed" || event.type === "matchStart") {
          refreshMatch();
          return;
        }

        switch (event.type) {
          case "build": {
            applyBuildEvent(match, event);

            break;
          }
          case "passTurn": {
            applyPassTurnEvent(match, event);
            refreshMatch();
            break;
          }
          case "move": {
            if (event.path.length === 0 || !match.getUnit(event.path[0])) {
              break;
            }

            applyMoveEvent(match, event);

            const finalPosition: Position = event.path[event.path.length - 1];

            switch (event.subEvent.type) {
              case "attack": {
                applyEmittableAttackEvent(match, event.subEvent);
                break;
              }
              case "ability": {
                applyAbilityEvent(match, event.subEvent, finalPosition);
                break;
              }
            }

            break;
          }
        }

        setEventTrigger((trigger) => trigger + 1);
      },
    },
  );

  return (
    <>
      {starcraft && (
        <p>
          {match.map.data.name} · Day {match.turn}
        </p>
      )}
      <p>
        {match.isStarcraft() ? "Your minerals" : "Your funds"}: {player.data.funds}
      </p>
      <button
        className="btn @select-none"
        disabled={!isPlayerTurn || awaitingDeployment || passTurnMutation.isLoading}
        onClick={() => {
          clearStrikeTarget();
          passTurnMutation.mutate({ type: "passTurn", ...actionInput });
        }}
      >
        {turnLabel}
      </button>
      {hasCrystals && (
        <p>
          Your team’s Crystals {countTeamCrystals(player.team)} / {crystalVictoryCount}.
          {match.status === "playing" && " Hold all three until your team’s next turn."}
        </p>
      )}
      {starcraft && (
        <section className="@flex @flex-wrap @items-center @gap-2" aria-label="Commander powers">
          <p>
            Power charge{" "}
            {player.data.powerMeter.toLocaleString(undefined, { maximumFractionDigits: 3 })} /{" "}
            {player.getMaxPowerMeter().toLocaleString()}
          </p>
          {[false, true].map((isSuper) => {
            const power = getStarcraftPower(player, isSuper);

            if (power === undefined) {
              return null;
            }

            return (
              <button
                className="btn"
                key={power.name}
                disabled={
                  !isPlayerTurn ||
                  hasActivePower ||
                  powerTargetMode !== null ||
                  powerMutation.isLoading ||
                  player.data.powerMeter < power.cost
                }
                onClick={() =>
                  power.effect.type === "strike"
                    ? setSelectingStrike(true)
                    : powerMutation.mutate({ type: "coPower", isSuper, ...actionInput })
                }
              >
                {power.name} ({power.cost.toLocaleString()})
              </button>
            );
          })}
          {activePower !== undefined && <p>{activePower.name} active</p>}
          {powerTargetMode === "strike" && (
            <>
              <p role="status">Choose an Orbital Strike center on the map.</p>
              <button className="btn" onClick={clearStrikeTarget}>
                Cancel targeting
              </button>
            </>
          )}
          {awaitingDeployment && (
            <>
              <p role="status">Choose a visible center to deploy Marines.</p>
              <button
                className="btn"
                disabled={powerMutation.isLoading}
                onClick={() => powerMutation.mutate({ type: "starcraftDeploy", ...actionInput })}
              >
                Skip deployment
              </button>
            </>
          )}
        </section>
      )}
      {starcraft && (
        <button
          className="btn"
          aria-expanded={researchOpen}
          disabled={awaitingDeployment}
          onClick={() => setResearchOpen(!researchOpen)}
        >
          Research Lab
        </button>
      )}
      {starcraft && researchOpen && !awaitingDeployment && (
        <ResearchPanel player={player} selectedLab={selectedLab} />
      )}
      {errorMessage !== undefined && <p role="alert">{errorMessage}</p>}
      <div ref={pixiHostRef} />
    </>
  );
}
