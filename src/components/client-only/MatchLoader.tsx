import type { inferRouterOutputs } from "@trpc/server";
import { useQuery } from "@tanstack/react-query";
import type { SpritesheetDataByArmy } from "frontend/components/match/getSpritesheetData";
import { trpc } from "frontend/utils/trpc-client";
import { loadSpritesFromSpriteMap } from "pixi/load-spritesheet";
import { Assets } from "pixi.js";
import type { AppRouter } from "server/routers/app";
import { applyStarcraftBoardUpdate, type StarcraftBoardUpdate } from "shared/types/battlefield";
import { MatchWrapper } from "shared/wrappers/match";
import { UnitWrapper } from "shared/wrappers/unit";
import { MatchRenderer } from "./MatchRenderer";

type Props = {
  matchId: string;
  playerId: string;
  spritesheetDataByArmy: SpritesheetDataByArmy;
};

type MatchSnapshot = inferRouterOutputs<AppRouter>["match"]["full"];

function wrapMatch(match: MatchSnapshot) {
  const wrapped = new MatchWrapper(
    match.id,
    match.leagueType,
    structuredClone(match.changeableTiles),
    match.rules,
    match.status,
    match.map,
    structuredClone(match.players),
    structuredClone(match.units),
    UnitWrapper,
    match.turn,
    "visibleTiles" in match ? match.visibleTiles : undefined,
  );
  wrapped.result = match.result;
  return wrapped;
}

export function MatchLoader({ matchId, playerId, spritesheetDataByArmy }: Props) {
  const spriteSheetQuery = useQuery({
    queryKey: ["spritesheets"],
    async queryFn() {
      const [sheets] = await Promise.all([
        loadSpritesFromSpriteMap(spritesheetDataByArmy),
        Assets.load("/aw2Font.fnt"),
      ]);
      return sheets;
    },
  });

  const input = { matchId, playerId };
  const utils = trpc.useUtils();
  const fullMatchQuery = trpc.match.full.useQuery(input, {
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    select: wrapMatch,
  });
  const refreshMatch = async () => (await fullMatchQuery.refetch()).data;

  function prepareUpdate(update: StarcraftBoardUpdate) {
    const view = utils.match.full.getData(input);

    if (view === undefined || view.revision + 1 < update.revision) {
      return { commit: refreshMatch };
    }

    if (view.revision >= update.revision) {
      return undefined;
    }

    return {
      animation: update.animation,
      live: true,
      commit() {
        const current = utils.match.full.getData(input);

        if (current?.revision !== view.revision) {
          return undefined;
        }

        const next = applyStarcraftBoardUpdate(current, update);
        utils.match.full.setData(input, next);
        return wrapMatch(next);
      },
    };
  }

  if (fullMatchQuery.data === undefined || spriteSheetQuery.data === undefined) {
    return fullMatchQuery.isError || spriteSheetQuery.isError ? (
      <p role="alert">Unable to load the match.</p>
    ) : (
      <p>Loading match data…</p>
    );
  }

  const player = fullMatchQuery.data.getPlayerById(playerId);

  if (player === undefined) {
    throw new Error("Could not find player by playerId in match wrapper in MatchLoader");
  }

  return (
    <MatchRenderer
      key={matchId}
      match={fullMatchQuery.data}
      spriteSheets={spriteSheetQuery.data}
      refreshMatch={refreshMatch}
      prepareUpdate={prepareUpdate}
      player={player}
    />
  );
}
