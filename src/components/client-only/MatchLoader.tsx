import { useQuery } from "@tanstack/react-query";
import type { SpritesheetDataByArmy } from "frontend/components/match/getSpritesheetData";
import { trpc } from "frontend/utils/trpc-client";
import { loadSpritesFromSpriteMap } from "pixi/load-spritesheet";
import { Assets } from "pixi.js";
import { MatchWrapper } from "shared/wrappers/match";
import { UnitWrapper } from "shared/wrappers/unit";
import { MatchRenderer } from "./MatchRenderer";

type Props = {
  matchId: string;
  playerId: string;
  spritesheetDataByArmy: SpritesheetDataByArmy;
};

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

  const fullMatchQuery = trpc.match.full.useQuery(
    { matchId, playerId },
    {
      queryKey: [
        "match.full",
        {
          matchId,
          playerId,
        },
      ],
      refetchIntervalInBackground: false,
      refetchOnReconnect: true,
      //refetchInterval: 10000,
      refetchOnWindowFocus: true,
      select(match) {
        return new MatchWrapper(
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
        );
      },
    },
  );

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
    <div className="@w-full @h-full @flex @flex-col @items-center @justify-center @py-4">
      <MatchRenderer
        key={matchId}
        match={fullMatchQuery.data}
        spriteSheets={spriteSheetQuery.data}
        refreshMatch={() => void fullMatchQuery.refetch()}
        player={player}
      />
    </div>
  );
}
