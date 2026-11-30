"use client";

import { Application, Point } from "pixi.js";
import { AnimationQueue } from "pixi/animation-queue";
import { playBattlefieldAnimation } from "pixi/battlefield-animation";
import { baseTileSize, mapBorder, renderedTileSize } from "pixi/board-geometry";
import { popMenu } from "pixi/in-game-menus/navigation";
import { handleClick, handleHover } from "pixi/handleClick";
import { createTilesContainer } from "pixi/interactiveTileFunctions";
import type { LoadedSpriteSheet } from "pixi/load-spritesheet";
import { clearLayer, setupApp } from "pixi/setupApp";
import type { PathNode } from "pixi/show-pathing";
import { trpcActions } from "pixi/trpcActions";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MainAction } from "shared/schemas/action";
import { getAttackableTiles } from "shared/match-logic/pathing";
import { isSamePosition, type Position } from "shared/schemas/position";
import type { BattlefieldAnimation } from "shared/types/battlefield";
import { canChooseDeploymentCenter, getPowerCross } from "shared/starcraft/powers";
import type { MatchWrapper } from "shared/wrappers/match";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";
import type { UnitWrapper } from "shared/wrappers/unit";

export type PowerTargetMode = "strike" | "deployment" | null;

let rendererInstances = 0;

type QueuedFrame = {
  animation?: BattlefieldAnimation;
  commit: () => MatchWrapper | undefined | Promise<MatchWrapper | undefined>;
};

export function usePixi(
  match: MatchWrapper,
  spriteSheets: LoadedSpriteSheet,
  player: PlayerInMatchWrapper,
  eventTrigger: number,
  setMenuHelp: (message: string | null) => void,
  powerTargetMode: PowerTargetMode,
  cancelPowerTarget: () => void,
  refreshMatch: () => Promise<MatchWrapper | undefined>,
  reducedMotion: boolean,
) {
  const pixiHostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<ReturnType<typeof setupApp> | null>(null);
  const scanKey = useRef("");
  const renderedMatch = useRef(match);
  const inFlight = useRef(false);
  const [animating, setAnimating] = useState(false);
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const inspectionId = useRef<string | null>(null);
  const [hoveredTile, setHoveredTile] = useState<Position | null>(null);
  const restoreMovement = useRef<(() => void) | null>(null);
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
    setMenuHelp,
    cancelPowerTarget,
    mutateAsync,
    refreshMatch,
    reducedMotion,
  });

  useLayoutEffect(() => {
    current.current = {
      match,
      spriteSheets,
      player,
      powerTargetMode,
      setMenuHelp,
      cancelPowerTarget,
      mutateAsync,
      refreshMatch,
      reducedMotion,
    };
  });

  const [queue] = useState(
    () =>
      new AnimationQueue(setAnimating, () => {
        void current.current.refreshMatch();
      }),
  );

  const reset = useCallback(() => {
    const scene = sceneRef.current;

    if (scene !== null) {
      clearLayer(scene.range);
      clearLayer(scene.menus);
    }

    current.current.setMenuHelp(null);
    selected.current = null;
    moveTiles.current = null;
    path.current = null;
    restoreMovement.current = null;
  }, []);

  const inspect = useCallback((snapshot: MatchWrapper, unitId: string | null) => {
    const scene = sceneRef.current;
    const unit =
      unitId === null
        ? undefined
        : snapshot.units.find((candidate) => candidate.getRenderId() === unitId);
    const viewer = snapshot.getPlayerById(current.current.player.data.id);
    const visible =
      unit !== undefined && viewer?.team.canSeeUnitAtPosition(unit.data.position) === true;
    inspectionId.current = visible ? unitId : null;
    setInspectedId(inspectionId.current);

    if (scene === null) {
      return;
    }

    clearLayer(scene.inspection);

    if (visible && unit.getAttackRange() !== undefined) {
      const tiles = getAttackableTiles(snapshot, unit);
      const preview = createTilesContainer(tiles, "#ff664d", 998, "inspectionRange");
      preview.eventMode = "none";
      scene.inspection.addChild(preview);
    }
  }, []);

  const clearInspection = useCallback(() => {
    inspect(renderedMatch.current, null);
  }, [inspect]);

  const reconcile = useCallback(
    (latest: MatchWrapper) => {
      const scene = sceneRef.current;
      const viewer = latest.getPlayerById(current.current.player.data.id);

      if (scene === null || viewer === undefined) {
        return;
      }

      renderedMatch.current = latest;
      scene.map.reconcile(latest);
      scene.updateFog(latest.visibleTiles);
      scene.units.reconcile(latest);

      if (inspectionId.current !== null) {
        inspect(latest, inspectionId.current);
      }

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
    },
    [inspect],
  );

  const enqueueFrame = useCallback(
    (prepare: (frame: MatchWrapper) => QueuedFrame | undefined) => {
      queue.add(async (signal) => {
        const next = prepare(renderedMatch.current);

        if (next === undefined) {
          return;
        }

        reset();

        const scene = sceneRef.current;

        if (scene !== null && next.animation !== undefined && !current.current.reducedMotion) {
          await playBattlefieldAnimation(scene, renderedMatch.current, next.animation, signal);
        }

        if (!signal.aborted) {
          const frame = await next.commit();

          if (!signal.aborted && frame !== undefined) {
            reconcile(frame);
          }
        }
      });
    },
    [queue, reconcile, reset],
  );

  const sendAction = useCallback(
    async (action: MainAction) => {
      if (queue.busy || inFlight.current) {
        return;
      }

      const state = current.current;
      inFlight.current = true;

      try {
        await state.mutateAsync({
          ...action,
          playerId: state.player.data.id,
          matchId: state.match.id,
        });
      } catch {
        // The mutation retains the server error for the controls.
      } finally {
        inFlight.current = false;
      }
    },
    [queue],
  );

  const goBack = useCallback(() => {
    const scene = sceneRef.current;

    if (scene === null) {
      return false;
    }

    if (queue.busy || inFlight.current) {
      return true;
    }

    const state = current.current;

    if (state.powerTargetMode !== null) {
      state.cancelPowerTarget();
      return true;
    }

    const menu = scene.menus.children.at(-1);

    if (menu !== undefined && (menu.name !== "preAttackBox" || restoreMovement.current !== null)) {
      state.setMenuHelp(null);

      if (popMenu(scene.menus)) {
        return true;
      }

      const restore = restoreMovement.current;

      if (restore !== null) {
        restore();
      } else {
        reset();
      }

      return true;
    }

    if (selected.current !== null) {
      reset();
      return true;
    }

    return false;
  }, [queue, reset]);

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
      if (queue.busy || inFlight.current) {
        return;
      }

      const state = current.current;

      if (state.powerTargetMode === "strike") {
        void sendAction({ type: "coPower", isSuper: false, target: position }).then(() => {
          current.current.cancelPowerTarget();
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
        state.setMenuHelp,
        reset,
        restoreMovement,
      );
    };

    const onTileHover = (position: Position) => {
      if (queue.busy || inFlight.current) {
        return;
      }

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
    const pointer = new Point();

    function findTile(event: MouseEvent): Position | null {
      app.renderer.events.mapPositionToPoint(pointer, event.clientX, event.clientY);
      const local = scene.camera.toLocal(pointer);
      const position: Position = [
        Math.floor((local.x - mapBorder) / baseTileSize),
        Math.floor((local.y - mapBorder) / baseTileSize),
      ];
      return renderedMatch.current.map.isOutOfBounds(position) ? null : position;
    }

    function onContextMenu(event: MouseEvent) {
      event.preventDefault();

      if (goBack()) {
        return;
      }

      reset();
      const position = findTile(event);
      const snapshot = renderedMatch.current;
      const id = position === null ? null : (snapshot.getUnit(position)?.getRenderId() ?? null);
      inspect(snapshot, id);
    }

    function onPointerMove(event: PointerEvent) {
      const position = findTile(event);
      setHoveredTile((previous) =>
        previous !== null && position !== null && isSamePosition(previous, position)
          ? previous
          : position,
      );
    }

    const clearHover = () => setHoveredTile(null);
    const preventDrag = (event: DragEvent) => event.preventDefault();
    app.view.addEventListener("contextmenu", onContextMenu);
    app.view.addEventListener("pointermove", onPointerMove);
    app.view.addEventListener("pointerleave", clearHover);
    app.view.addEventListener("dragstart", preventDrag);
    app.view.draggable = false;
    scanKey.current = "";
    reconcile(initial.match);
    app.view.dataset.pixiInstance = String(++rendererInstances);
    app.view.style.imageRendering = "pixelated";
    host.appendChild(app.view);

    return () => {
      app.view.removeEventListener("contextmenu", onContextMenu);
      app.view.removeEventListener("pointermove", onPointerMove);
      app.view.removeEventListener("pointerleave", clearHover);
      app.view.removeEventListener("dragstart", preventDrag);
      queue.clear();
      reset();
      sceneRef.current = null;
      app.destroy(true, { children: true, texture: false, baseTexture: false });
    };
  }, [goBack, inspect, matchId, queue, reconcile, reset, sendAction]);

  useLayoutEffect(() => {
    if (!queue.busy) {
      reset();
      reconcile(match);
    }
  }, [match, player, eventTrigger, queue, reconcile, reset]);

  useLayoutEffect(reset, [powerTargetMode, reset]);

  const resetPlayback = useCallback(() => {
    queue.clear();
    reset();
    reconcile(current.current.match);
  }, [queue, reconcile, reset]);

  return {
    pixiHostRef,
    actionError: actionMutation.error?.message,
    dismissActionError: actionMutation.reset,
    resetControls: reset,
    goBack,
    clearInspection,
    inspectedId,
    hoveredTile,
    sendAction,
    enqueueFrame,
    resetPlayback,
    animating,
    busy: animating || actionMutation.isLoading,
  };
}
