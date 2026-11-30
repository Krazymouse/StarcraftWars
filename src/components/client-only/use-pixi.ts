"use client";

import { Application } from "pixi.js";
import { renderedTileSize } from "pixi/board-geometry";
import { handleClick, handleHover } from "pixi/handleClick";
import { createTilesContainer } from "pixi/interactiveTileFunctions";
import type { LoadedSpriteSheet } from "pixi/load-spritesheet";
import { clearLayer, setupApp } from "pixi/setupApp";
import type { PathNode } from "pixi/show-pathing";
import { trpcActions } from "pixi/trpcActions";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import type { MainAction } from "shared/schemas/action";
import type { Position } from "shared/schemas/position";
import { canChooseDeploymentCenter, getPowerCross } from "shared/starcraft/powers";
import type { MatchWrapper } from "shared/wrappers/match";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";
import type { UnitWrapper } from "shared/wrappers/unit";

export type PowerTargetMode = "strike" | "deployment" | null;

let rendererInstances = 0;

export function usePixi(
  match: MatchWrapper,
  spriteSheets: LoadedSpriteSheet,
  player: PlayerInMatchWrapper,
  eventTrigger: number,
  openResearchLab: (position: Position) => void,
  powerTargetMode: PowerTargetMode,
  clearStrikeTarget: () => void,
) {
  const pixiHostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<ReturnType<typeof setupApp> | null>(null);
  const scanKey = useRef("");
  const selected = useRef<UnitWrapper | null>(null);
  const moveTiles = useRef<Map<Position, PathNode> | null>(null);
  const rangeMode = useRef<"attack" | "movement" | "vision">("movement");
  const path = useRef<Position[] | null>(null);
  const { actionMutation } = trpcActions();
  const { mutateAsync } = actionMutation;
  const matchId = match.id;

  const current = useRef({
    match,
    spriteSheets,
    player,
    powerTargetMode,
    openResearchLab,
    clearStrikeTarget,
    mutateAsync,
  });

  useLayoutEffect(() => {
    current.current = {
      match,
      spriteSheets,
      player,
      powerTargetMode,
      openResearchLab,
      clearStrikeTarget,
      mutateAsync,
    };
  });

  const reset = useCallback(() => {
    const scene = sceneRef.current;

    if (scene !== null) {
      clearLayer(scene.range);
      clearLayer(scene.menus);
    }

    selected.current = null;
    moveTiles.current = null;
    path.current = null;
  }, []);

  const reconcile = useCallback(() => {
    const scene = sceneRef.current;
    const { match: latest, player: viewer } = current.current;

    if (scene === null) {
      return;
    }

    scene.map.reconcile(latest);
    scene.units.reconcile(latest);
    const activeScans = JSON.stringify(viewer.team.players.map(({ data }) => data.starcraftScan));

    if (scanKey.current === activeScans) {
      return;
    }

    scanKey.current = activeScans;
    clearLayer(scene.scan);
    const scanned: Position[] = [];

    for (let y = 0; y < latest.map.height; y++) {
      for (let x = 0; x < latest.map.width; x++) {
        if (viewer.team.isWithinStarcraftScan([x, y])) {
          scanned.push([x, y]);
        }
      }
    }

    if (scanned.length > 0) {
      const overlay = createTilesContainer(scanned, "#65bdf7", 998);
      overlay.eventMode = "none";
      overlay.alpha = 0.6;
      scene.scan.addChild(overlay);
    }
  }, []);

  const sendAction = useCallback(async (action: MainAction) => {
    const state = current.current;

    try {
      await state.mutateAsync({
        ...action,
        playerId: state.player.data.id,
        matchId: state.match.id,
      });
    } catch {
      // The mutation retains the server error for the controls.
    }
  }, []);

  useEffect(() => {
    const host = pixiHostRef.current;

    if (host === null) {
      return;
    }

    const initial = current.current;
    const app = new Application<HTMLCanvasElement>({
      autoDensity: true,
      resolution: window.devicePixelRatio,
      backgroundColor: "#000b2c",
      width: (initial.match.map.width + 1) * renderedTileSize,
      height: (initial.match.map.height + 1) * renderedTileSize,
    });

    const onTileClick = (position: Position) => {
      const state = current.current;

      if (state.powerTargetMode === "strike") {
        void sendAction({ type: "coPower", isSuper: false, target: position }).then(() => {
          current.current.clearStrikeTarget();
        });
        return;
      }

      if (state.powerTargetMode === "deployment") {
        if (canChooseDeploymentCenter(state.player, position)) {
          void sendAction({ type: "starcraftDeploy", target: position });
        }

        return;
      }

      handleClick(
        position,
        state.match,
        state.player,
        scene.range,
        scene.menus,
        selected,
        moveTiles,
        rangeMode,
        path,
        state.spriteSheets,
        sendAction,
        state.openResearchLab,
        reset,
      );
    };

    const onTileHover = (position: Position) => {
      const state = current.current;

      if (state.powerTargetMode !== null) {
        scene.range.getChildByName("powerTargetPreview")?.destroy({ children: true });

        if (
          state.powerTargetMode === "strike" ||
          canChooseDeploymentCenter(state.player, position)
        ) {
          const tiles = getPowerCross(position).filter(
            (tile) => !state.match.map.isOutOfBounds(tile),
          );
          const preview = createTilesContainer(
            tiles,
            state.powerTargetMode === "strike" ? "#f07968" : "#5adde4",
            1000,
            "powerTargetPreview",
          );
          preview.eventMode = "none";
          scene.range.addChild(preview);
        }

        return;
      }

      handleHover(position, scene.range, selected, moveTiles, path, state.spriteSheets);
    };

    const scene = setupApp(app, initial.match, initial.spriteSheets, onTileClick, onTileHover);
    sceneRef.current = scene;
    scanKey.current = "";
    reconcile();
    app.view.dataset.pixiInstance = String(++rendererInstances);
    app.view.style.imageRendering = "pixelated";
    host.appendChild(app.view);

    return () => {
      reset();
      sceneRef.current = null;
      app.destroy(true, { children: true, texture: false, baseTexture: false });
    };
  }, [matchId, reconcile, reset, sendAction]);

  useLayoutEffect(() => {
    reset();
    reconcile();
  }, [match, player, eventTrigger, reconcile, reset]);

  useLayoutEffect(reset, [powerTargetMode, reset]);

  return { pixiHostRef, actionError: actionMutation.error?.message };
}
