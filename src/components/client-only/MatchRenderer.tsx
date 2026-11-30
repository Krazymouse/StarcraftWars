"use client";
import { trpc } from "frontend/utils/trpc-client";
import { splitAdjacentPath } from "pixi/battlefield-animation";
import type { LoadedSpriteSheet } from "pixi/load-spritesheet";
import { useCallback, useState } from "react";
import { applyAbilityEvent } from "shared/match-logic/events/handlers/ability";
import { applyEmittableAttackEvent } from "shared/match-logic/events/handlers/attack/applyAttackEvent";
import { applyBuildEvent } from "shared/match-logic/events/handlers/build";
import { applyMoveEvent } from "shared/match-logic/events/handlers/move";
import { applyPassTurnEvent } from "shared/match-logic/events/handlers/passTurn";
import type { Position } from "shared/schemas/position";
import type { BattlefieldAnimation, StarcraftBoardUpdate } from "shared/types/battlefield";
import { countTeamCrystals, crystalVictoryCount } from "shared/starcraft/crystals";
import { getStarcraftPower } from "shared/starcraft/powers";
import type { MatchWrapper } from "shared/wrappers/match";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";
import { ResearchPanel } from "./ResearchPanel";
import { usePixi } from "./use-pixi";

type Props = {
  match: MatchWrapper;
  player: PlayerInMatchWrapper;
  spriteSheets: LoadedSpriteSheet;
  refreshMatch: () => Promise<MatchWrapper | undefined>;
  prepareUpdate: (update: StarcraftBoardUpdate) =>
    | {
        animation?: BattlefieldAnimation;
        commit: () => MatchWrapper | undefined | Promise<MatchWrapper | undefined>;
      }
    | undefined;
};

export function MatchRenderer({ match, player, spriteSheets, refreshMatch, prepareUpdate }: Props) {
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
  const { pixiHostRef, actionError, sendAction, enqueueFrame, resetPlayback, animating, busy } =
    usePixi(
      match,
      spriteSheets,
      player,
      eventTrigger,
      openResearchLab,
      powerTargetMode,
      clearStrikeTarget,
      refreshMatch,
    );

  const errorMessage = actionError;

  trpc.action.onEvent.useSubscription(
    {
      playerId: player.data.id,
      matchId: match.id,
    },
    {
      onStarted() {
        resetPlayback();
        enqueueFrame(() => ({ commit: refreshMatch }));
      },
      onData(event) {
        if (event.type === "starcraft-state-changed") {
          const { update } = event;

          if (update === undefined) {
            enqueueFrame(() => ({ commit: refreshMatch }));
          } else {
            enqueueFrame(() => prepareUpdate(update));
          }

          return;
        }

        if (event.type === "matchStart") {
          enqueueFrame(() => ({ commit: refreshMatch }));
          return;
        }

        enqueueFrame((frame) => {
          const mover =
            event.type === "move" && event.path.length > 0
              ? frame.getUnit(event.path[0])
              : undefined;
          const animation: BattlefieldAnimation | undefined =
            event.type === "move" && mover !== undefined && event.path.length > 1
              ? {
                  movement: {
                    unit: { ...mover.data, renderId: mover.getRenderId() },
                    segments: splitAdjacentPath(event.path),
                  },
                }
              : undefined;

          return {
            animation,
            commit() {
              if (event.type === "build") {
                applyBuildEvent(frame, event);
              } else if (event.type === "passTurn") {
                applyPassTurnEvent(frame, event);
                void refreshMatch();
              } else if (event.type === "move" && mover !== undefined) {
                applyMoveEvent(frame, event);
                const position = event.path[event.path.length - 1];

                if (event.subEvent.type === "attack") {
                  applyEmittableAttackEvent(frame, event.subEvent);
                } else if (event.subEvent.type === "ability") {
                  applyAbilityEvent(frame, event.subEvent, position);
                }
              }

              setEventTrigger((trigger) => trigger + 1);
              return frame;
            },
          };
        });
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
        disabled={!isPlayerTurn || awaitingDeployment || busy}
        onClick={() => {
          clearStrikeTarget();
          void sendAction({ type: "passTurn" });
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
                  busy ||
                  player.data.powerMeter < power.cost
                }
                onClick={() =>
                  power.effect.type === "strike"
                    ? setSelectingStrike(true)
                    : void sendAction({ type: "coPower", isSuper })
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
                disabled={busy}
                onClick={() => void sendAction({ type: "starcraftDeploy" })}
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
        <ResearchPanel player={player} selectedLab={selectedLab} disabled={busy} />
      )}
      {errorMessage !== undefined && <p role="alert">{errorMessage}</p>}
      <div ref={pixiHostRef} data-animating={animating} />
    </>
  );
}
