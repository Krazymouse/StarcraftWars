"use client";
import { useLocalStorage } from "frontend/utils/use-local-storage";
import { trpc } from "frontend/utils/trpc-client";
import { splitAdjacentPath } from "pixi/battlefield-animation";
import { renderedTileSize } from "pixi/board-geometry";
import type { LoadedSpriteSheet } from "pixi/load-spritesheet";
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { applyAbilityEvent } from "shared/match-logic/events/handlers/ability";
import { applyEmittableAttackEvent } from "shared/match-logic/events/handlers/attack/applyAttackEvent";
import { applyBuildEvent } from "shared/match-logic/events/handlers/build";
import { applyMoveEvent } from "shared/match-logic/events/handlers/move";
import { applyPassTurnEvent } from "shared/match-logic/events/handlers/passTurn";
import type { Army } from "shared/schemas/army";
import type { BattlefieldAnimation, StarcraftBoardUpdate } from "shared/types/battlefield";
import { countTeamCrystals, crystalVictoryCount } from "shared/starcraft/crystals";
import { getStarcraftPower } from "shared/starcraft/powers";
import type { MatchWrapper } from "shared/wrappers/match";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";
import styles from "./BattlefieldFrame.module.css";
import { BattlefieldHud } from "./BattlefieldHud";
import { PowerMeter } from "./PowerMeter";
import { UnitInspection } from "./UnitInspection";
import { usePixi } from "./use-pixi";

type Props = {
  match: MatchWrapper;
  player: PlayerInMatchWrapper;
  spriteSheets: LoadedSpriteSheet;
  refreshMatch: () => Promise<MatchWrapper | undefined>;
  prepareUpdate: (update: StarcraftBoardUpdate) =>
    | {
        animation?: BattlefieldAnimation;
        live?: boolean;
        commit: () => MatchWrapper | undefined | Promise<MatchWrapper | undefined>;
      }
    | undefined;
};

const factionColors: Record<Army, string> = {
  "orange-star": "#ff896c",
  "blue-moon": "#71c8fc",
  "green-earth": "#90da91",
  "yellow-comet": "#f8cc65",
  "black-hole": "#c29cf6",
};

function getTurnKey(match: MatchWrapper) {
  return match.status === "playing"
    ? `${match.turn}/${match.getCurrentTurnPlayer().data.slot}`
    : undefined;
}

export function MatchRenderer({ match, player, spriteSheets, refreshMatch, prepareUpdate }: Props) {
  const [eventTrigger, setEventTrigger] = useState(0);
  const [turnBanner, setTurnBanner] = useState<string>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [reduceMotion, setReduceMotion] = useLocalStorage("battlefieldReduceMotion", null);
  const reducedMotion = reduceMotion === "true";
  const [menuHelp, setMenuHelp] = useState<string | null>(null);
  const [selectingStrike, setSelectingStrike] = useState(false);
  const [pausedDeployment, setPausedDeployment] = useState<number>();
  const isPlayerTurn =
    match.status === "playing" && match.getCurrentTurnPlayer().data.id === player.data.id;
  const awaitingDeployment = isPlayerTurn && player.data.starcraftScan?.awaitingDeployment === true;
  const cancelPowerTarget = useCallback(() => {
    setSelectingStrike(false);

    if (awaitingDeployment) {
      setPausedDeployment(player.data.timesPowerUsed);
    }
  }, [awaitingDeployment, player.data.timesPowerUsed]);
  const powerTargetMode =
    awaitingDeployment && pausedDeployment !== player.data.timesPowerUsed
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

  const surrender = trpc.match.surrender.useMutation();
  const winners = match.result?.winningTeamPlayerIds;
  const turnLabel =
    match.status === "finished"
      ? match.result?.reason === "administrative"
        ? "Match terminated"
        : match.result !== undefined
          ? winners == null || winners.length === 0
            ? "Draw"
            : winners.includes(player.data.id)
              ? "Victory"
              : "Defeat"
          : match.isStarcraft()
            ? player.team.players.some(({ data }) => data.status === "alive")
              ? "Victory"
              : "Defeat"
            : "Match complete"
      : player.data.status === "surrendered"
        ? "Surrendered"
        : "End Turn";
  const {
    pixiHostRef,
    actionError: gameplayError,
    dismissActionError,
    sendAction,
    enqueueFrame,
    resetPlayback,
    resetControls,
    goBack,
    clearInspection,
    inspectedId,
    hoveredTile,
    animating,
    busy,
  } = usePixi(
    match,
    spriteSheets,
    player,
    eventTrigger,
    setMenuHelp,
    powerTargetMode,
    cancelPowerTarget,
    refreshMatch,
    reducedMotion,
  );

  useEffect(() => {
    if (turnBanner === undefined) {
      return;
    }

    const timeout = window.setTimeout(() => setTurnBanner(undefined), 2000);
    return () => window.clearTimeout(timeout);
  }, [turnBanner]);

  useEffect(() => {
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape") {
        return;
      }

      cancelPowerTarget();
      setSettingsOpen(false);
      resetControls();
      clearInspection();
    }

    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [clearInspection, cancelPowerTarget, resetControls]);

  const actionError = surrender.error?.message ?? gameplayError;

  function announceTurn(before: string | undefined, next: MatchWrapper) {
    const after = getTurnKey(next);

    if (
      before !== after &&
      after !== undefined &&
      next.getCurrentTurnPlayer().data.id === player.data.id
    ) {
      setTurnBanner(after);
    }
  }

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
            enqueueFrame((frame) => {
              const pending = prepareUpdate(update);

              if (pending === undefined) {
                return undefined;
              }

              const before = getTurnKey(frame);
              return {
                animation: pending.animation,
                async commit() {
                  const next = await pending.commit();

                  if (next !== undefined && pending.live === true) {
                    announceTurn(before, next);
                  }

                  return next;
                },
              };
            });
          }

          return;
        }

        if (event.type === "matchStart" || event.type === "match-updated") {
          if (event.type === "match-updated" && event.finished) {
            resetPlayback();
          }

          enqueueFrame(() => ({ commit: refreshMatch }));
          return;
        }

        enqueueFrame((frame) => {
          const before = getTurnKey(frame);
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
                announceTurn(before, frame);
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

  const boardWidth = (match.map.width + 1) * renderedTileSize;
  const boardHeight = (match.map.height + 1) * renderedTileSize;
  const frameStyle = {
    "--board-width": `${boardWidth}px`,
    "--board-ratio": boardWidth / boardHeight,
    "--faction-color": factionColors[player.data.army],
  } as CSSProperties;
  const inspectedUnit =
    inspectedId === null
      ? undefined
      : match.units.find((unit) => unit.getRenderId() === inspectedId);

  return (
    <div className={styles.layout}>
      <div className={styles.match} style={frameStyle}>
        <div className={styles.matchInfo}>
          <span>
            {match.map.data.name} · Day {match.turn}
          </span>
          {match.status === "playing" && (
            <span>{match.getCurrentTurnPlayer().data.name}’s turn</span>
          )}
        </div>
        <div
          className={styles.frameShell}
          data-active-turn={isPlayerTurn}
          data-reduced-motion={reducedMotion}
        >
          <section
            className={styles.frame}
            aria-label="Battlefield"
            data-reduced-motion={reducedMotion}
            onContextMenuCapture={(event) => {
              event.preventDefault();

              if (settingsOpen) {
                event.stopPropagation();
                setSettingsOpen(false);
              } else if (!(event.target instanceof HTMLCanvasElement)) {
                goBack();
              }
            }}
          >
            <div className={styles.toolbar}>
              {starcraft && (
                <PowerMeter
                  player={player}
                  controlsDisabled={
                    !isPlayerTurn || hasActivePower || powerTargetMode !== null || busy
                  }
                  onActivate={(isSuper) => {
                    if (getStarcraftPower(player, isSuper)?.effect.type === "strike") {
                      setSelectingStrike(true);
                    } else {
                      void sendAction({ type: "coPower", isSuper });
                    }
                  }}
                />
              )}
              <span className={styles.minerals}>
                <span className={styles.mineralIcon} aria-hidden="true" />
                <span aria-label={starcraft ? "Minerals" : "Funds"}>
                  {player.data.funds.toLocaleString()}
                </span>
              </span>
              <div className={styles.turnControls}>
                <button
                  className={styles.command}
                  type="button"
                  disabled={!isPlayerTurn || awaitingDeployment || busy}
                  onClick={() => {
                    cancelPowerTarget();
                    void sendAction({ type: "passTurn" });
                  }}
                >
                  {turnLabel}
                </button>
                <button
                  className={styles.command}
                  type="button"
                  aria-expanded={settingsOpen}
                  onClick={() => setSettingsOpen(!settingsOpen)}
                >
                  Settings
                </button>
              </div>
              {settingsOpen && (
                <div className={styles.settingsPanel}>
                  <label>
                    <input
                      type="checkbox"
                      checked={reducedMotion}
                      onChange={(event) => setReduceMotion(event.target.checked ? "true" : null)}
                    />
                    Reduce motion
                  </label>
                  {match.status === "playing" && player.data.status === "alive" && (
                    <button
                      type="button"
                      className={styles.command}
                      disabled={surrender.isLoading}
                      onClick={() => {
                        if (window.confirm("Surrender this match?")) {
                          surrender.mutate({ matchId: match.id, playerId: player.data.id });
                          setSettingsOpen(false);
                        }
                      }}
                    >
                      Surrender
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className={styles.board}>
              <div className={styles.canvas} ref={pixiHostRef} data-animating={animating} />
              {turnBanner !== undefined && (
                <div className={styles.turnBanner} key={turnBanner} role="status">
                  YOUR TURN
                </div>
              )}
              {(powerTargetMode !== null ||
                actionError !== undefined ||
                activePower !== undefined) && (
                <div className={styles.notice}>
                  {actionError !== undefined && (
                    <>
                      <span role="alert">{actionError}</span>
                      <button
                        className={styles.command}
                        type="button"
                        onClick={() => {
                          dismissActionError();
                          surrender.reset();
                        }}
                      >
                        Dismiss
                      </button>
                    </>
                  )}
                  {powerTargetMode === "strike" && (
                    <>
                      <span role="status">Choose an Orbital Strike center on the battlefield.</span>
                      <button className={styles.command} type="button" onClick={cancelPowerTarget}>
                        Cancel targeting
                      </button>
                    </>
                  )}
                  {awaitingDeployment && (
                    <>
                      {powerTargetMode === "deployment" ? (
                        <span role="status">Choose a visible center to deploy Marines.</span>
                      ) : (
                        <button
                          className={styles.command}
                          type="button"
                          onClick={() => setPausedDeployment(undefined)}
                        >
                          Choose deployment
                        </button>
                      )}
                      <button
                        className={styles.command}
                        type="button"
                        disabled={busy}
                        onClick={() => void sendAction({ type: "starcraftDeploy" })}
                      >
                        Skip deployment
                      </button>
                    </>
                  )}
                  {powerTargetMode === null && activePower !== undefined && (
                    <span>{activePower.name} active</span>
                  )}
                </div>
              )}
              {menuHelp !== null && (
                <div className={styles.menuHelp} role="status">
                  {menuHelp}
                </div>
              )}
            </div>
            <BattlefieldHud viewer={player} position={hoveredTile} />
          </section>
        </div>
        {hasCrystals && (
          <p className={styles.objectives}>
            Your team’s Crystals {countTeamCrystals(player.team)} / {crystalVictoryCount}.
            {match.status === "playing" && " Hold all three until your team’s next turn."}
          </p>
        )}
        {inspectedUnit !== undefined && (
          <UnitInspection unit={inspectedUnit} spriteSheets={spriteSheets} />
        )}
      </div>
    </div>
  );
}
