"use client";

import { Application } from "pixi.js";
import { AnimationQueue } from "pixi/animation-queue";
import { playBattlefieldAnimation } from "pixi/battlefield-animation";
import { renderedTileSize } from "pixi/board-geometry";
import { handleClick, handleHover } from "pixi/handleClick";
import { createTilesContainer } from "pixi/interactiveTileFunctions";
import type { LoadedSpriteSheet } from "pixi/load-spritesheet";
import { clearLayer, setupApp } from "pixi/setupApp";
import type { PathNode } from "pixi/show-pathing";
import { trpcActions } from "pixi/trpcActions";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MainAction } from "shared/schemas/action";
import type { Position } from "shared/schemas/position";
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
  clearStrikeTarget: () => void,
  refreshMatch: () => Promise<MatchWrapper | undefined>,
  reducedMotion: boolean,
) {
  const pixiHostRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<ReturnType<typeof setupApp> | null>(null);
  const scanKey = useRef("");
  const renderedMatch = useRef(match);
  const inFlight = useRef(false);
  const [animating, setAnimating] = useState(false);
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
    clearStrikeTarget,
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
      clearStrikeTarget,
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
  }, []);

  const reconcile = useCallback((latest: MatchWrapper) => {
    const scene = sceneRef.current;
    const viewer = latest.getPlayerById(current.current.player.data.id);

    if (scene === null || viewer === undefined) {
      return;
    }

    renderedMatch.current = latest;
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
        state.setMenuHelp,
        reset,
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
    scanKey.current = "";
    reconcile(initial.match);
    app.view.dataset.pixiInstance = String(++rendererInstances);
    app.view.style.imageRendering = "pixelated";
    host.appendChild(app.view);

    return () => {
      queue.clear();
      reset();
      sceneRef.current = null;
      app.destroy(true, { children: true, texture: false, baseTexture: false });
    };
  }, [matchId, queue, reconcile, reset, sendAction]);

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
    sendAction,
    enqueueFrame,
    resetPlayback,
    animating,
    busy: animating || actionMutation.isLoading,
  };
}
