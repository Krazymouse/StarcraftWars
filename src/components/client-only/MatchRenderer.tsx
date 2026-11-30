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
  const openResearchLab = useCallback((position: Position) => {
    setSelectedLab(position);
    setResearchOpen(true);
  }, []);
  const isPlayerTurn =
    match.status === "playing" && match.getCurrentTurnPlayer().data.id === player.data.id;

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
  );

  const passTurnMutation = trpc.action.send.useMutation();
  const errorMessage = actionError ?? passTurnMutation.error?.message;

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
      <p>
        {match.isStarcraft() ? "Your minerals" : "Your funds"}: {player.data.funds}
      </p>
      <button
        className="btn @select-none"
        disabled={!isPlayerTurn || passTurnMutation.isLoading}
        onClick={() =>
          passTurnMutation.mutate({
            type: "passTurn",
            playerId: player.data.id,
            matchId: match.id,
          })
        }
      >
        {turnLabel}
      </button>
      {match.isStarcraft() && (
        <button
          className="btn"
          aria-expanded={researchOpen}
          onClick={() => setResearchOpen(!researchOpen)}
        >
          Research Lab
        </button>
      )}
      {match.isStarcraft() && researchOpen && (
        <ResearchPanel player={player} selectedLab={selectedLab} />
      )}
      {errorMessage !== undefined && <p role="alert">{errorMessage}</p>}
      <div ref={pixiHostRef} />
    </>
  );
}
