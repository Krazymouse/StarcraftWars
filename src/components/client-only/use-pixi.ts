"use client";
import type { Container, DisplayObject } from "pixi.js";
import { Application } from "pixi.js";
import type { LoadedSpriteSheet } from "pixi/load-spritesheet";
import { setupApp } from "pixi/setupApp";
import { useEffect, useRef } from "react";
import type { MainAction } from "shared/schemas/action";
import type { Position } from "shared/schemas/position";
import { canChooseDeploymentCenter, getPowerCross } from "shared/starcraft/powers";
import type { MatchWrapper } from "shared/wrappers/match";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";
import type { FrontendUnit } from "../../frontend/components/match/FrontendUnit";
import type { ChangeableTileWithSprite } from "../../frontend/components/match/types";
import { handleClick, handleHover } from "../../pixi/handleClick";
import { createTilesContainer } from "../../pixi/interactiveTileFunctions";
import type { PathNode } from "../../pixi/show-pathing";
import { trpcActions } from "../../pixi/trpcActions";
import type { UnitWrapper } from "../../shared/wrappers/unit";
import { renderMultiplier, renderedTileSize } from "./MatchRenderer";

export const usePixi = (
  match: MatchWrapper<ChangeableTileWithSprite, FrontendUnit>,
  spriteSheets: LoadedSpriteSheet,
  player: PlayerInMatchWrapper,
  eventTrigger: number,
  openResearchLab: (position: Position) => void,
  powerTargetMode: "strike" | "deployment" | null,
  clearStrikeTarget: () => void,
) => {
  //containers holding pixi elements
  const pixiHostRef = useRef<HTMLDivElement | null>(null);
  const mapContainerRef = useRef<Container<DisplayObject> | null>(null);
  const unitContainerRef = useRef<Container<DisplayObject> | null>(null);
  const interactiveContainerRef = useRef<Container<DisplayObject> | null>(null);

  // the unit we've clicked (the one that will be seeing sub action menu), we keep it here to reference it later on
  const currentUnitClickedRef = useRef<UnitWrapper | null>(null);

  // when user clicks an unit, we need a variable to determine if we show them unit's movement range, attack range or vision (for fog)
  const unitRangeShowRef = useRef<"attack" | "movement" | "vision">("movement");

  //TODO: To some extent, these three all store the same type of information (positions), however, they store it at different times...
  const moveTilesRef = useRef<Map<Position, PathNode> | null>(null);

  const pathRef = useRef<Position[] | null>(null);

  const { actionMutation } = trpcActions();
  const { mutateAsync } = actionMutation;

  useEffect(() => {
    const host = pixiHostRef.current;

    if (host === null) {
      return;
    }

    const app = new Application<HTMLCanvasElement>({
      autoDensity: true,
      resolution: window.devicePixelRatio,
      backgroundColor: "#000b2c",
      width: match.map.width * renderedTileSize + renderedTileSize,
      height: match.map.height * renderedTileSize + renderedTileSize,
    });

    app.view.style.imageRendering = "pixelated";
    host.appendChild(app.view);

    const sendAction = async (action: MainAction) => {
      try {
        await mutateAsync({
          playerId: player.data.id,
          matchId: match.id,
          ...action,
        });
      } catch {
        // The mutation exposes the error beside the match controls.
      }
    };

    const onTileClick = async (pos: Position) => {
      if (powerTargetMode === "strike") {
        await sendAction({ type: "coPower", isSuper: false, target: pos });
        clearStrikeTarget();
        return;
      }

      if (powerTargetMode === "deployment") {
        if (canChooseDeploymentCenter(player, pos)) {
          await sendAction({ type: "starcraftDeploy", target: pos });
        }

        return;
      }

      if (
        mapContainerRef.current !== null &&
        unitContainerRef.current !== null &&
        interactiveContainerRef.current !== null
      ) {
        await handleClick(
          pos,
          match,
          player,
          mapContainerRef.current,
          unitContainerRef.current,
          interactiveContainerRef.current,
          currentUnitClickedRef,
          moveTilesRef,
          unitRangeShowRef,
          pathRef,
          spriteSheets,
          sendAction,
          openResearchLab,
        );
      }
    };

    const onTileHover = async (pos: Position) => {
      if (powerTargetMode !== null) {
        const mapLayer = mapContainerRef.current;
        mapLayer?.getChildByName("powerTargetPreview")?.destroy({ children: true });

        if (powerTargetMode === "strike" || canChooseDeploymentCenter(player, pos)) {
          const positions = getPowerCross(pos).filter((tile) => !match.map.isOutOfBounds(tile));
          const preview = createTilesContainer(
            positions,
            powerTargetMode === "strike" ? "#f07968" : "#5adde4",
            1000,
            "powerTargetPreview",
          );
          preview.eventMode = "none";
          mapLayer?.addChild(preview);
        }

        return;
      }

      if (
        mapContainerRef.current !== null &&
        unitContainerRef.current !== null &&
        interactiveContainerRef.current !== null
      ) {
        await handleHover(
          pos,
          match,
          player,
          mapContainerRef.current,
          unitContainerRef.current,
          interactiveContainerRef.current,
          currentUnitClickedRef,
          moveTilesRef,
          unitRangeShowRef,
          pathRef,
          spriteSheets,
          sendAction,
        );
      }
    };

    const { mapContainer, unitContainer, interactiveContainer } = setupApp(
      app,
      match,
      renderMultiplier,
      spriteSheets,
      onTileClick,
      onTileHover,
    );
    mapContainerRef.current = mapContainer;
    unitContainerRef.current = unitContainer;
    interactiveContainerRef.current = interactiveContainer;
    mapContainerRef.current.eventMode = "static";

    if (player.team.players.some(({ data }) => data.starcraftScan !== undefined)) {
      const scanned: Position[] = [];

      for (let y = 0; y < match.map.height; y++) {
        for (let x = 0; x < match.map.width; x++) {
          if (player.team.isWithinStarcraftScan([x, y])) {
            scanned.push([x, y]);
          }
        }
      }

      const overlay = createTilesContainer(scanned, "#65bdf7", 998);
      overlay.eventMode = "none";
      overlay.alpha = 0.6;
      mapContainer.addChild(overlay);
    }

    return () => {
      currentUnitClickedRef.current = null;
      moveTilesRef.current = null;
      pathRef.current = null;
      app.destroy(true, { children: true });
    };
  }, [
    clearStrikeTarget,
    eventTrigger,
    match,
    mutateAsync,
    openResearchLab,
    player,
    powerTargetMode,
    spriteSheets,
  ]);

  return { pixiHostRef, actionError: actionMutation.error?.message };
};
