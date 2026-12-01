import type { Match, WWMap } from "@prisma/client";
import { prisma } from "server/prisma/prisma-client";
import { MatchWrapper } from "shared/wrappers/match";
import { pageMatchIndex } from "./page-match-index";
import { playerMatchIndex } from "./player-match-index";
import type { ChangeableTile } from "../shared/types/server-match-state";
import { willBeChangeableTile } from "../shared/schemas/tile";
import {
  applyMainEventToMatch,
  applySubEventToMatch,
} from "../shared/match-logic/events/apply-event-to-match";
import { UnitWrapper } from "shared/wrappers/unit";

const getChangeableTilesFromMap = (map: WWMap): ChangeableTile[] => {
  const changeableTiles: ChangeableTile[] = [];

  for (let y = 0; y < map.tiles.length; y++) {
    for (let x = 0; x < map.tiles[y].length; x++) {
      const tile = map.tiles[y][x];

      if (willBeChangeableTile(tile)) {
        if (tile.type === "unusedSilo") {
          changeableTiles.push({
            type: tile.type,
            position: [x, y],
            fired: false,
          });
        } else if (tile.type === "pipeSeam") {
          changeableTiles.push({
            type: tile.type,
            position: [x, y],
            hp: 99,
          });
        } else {
          changeableTiles.push({
            type: tile.type,
            position: [x, y],
            playerSlot: tile.playerSlot,
          });
        }
      }
    }
  }

  return changeableTiles;
};

function createMatch(rawMatch: Match, rawMap: WWMap) {
  const players = structuredClone(rawMatch.playerState);

  if (players.length > 0 && !players.some(({ isHost }) => isHost === true)) {
    players[0].isHost = true;
  }

  return new MatchWrapper(
    rawMatch.id,
    rawMatch.leagueType,
    getChangeableTilesFromMap(rawMap),
    rawMatch.rules,
    rawMatch.status === "finished" ? "playing" : rawMatch.status,
    rawMap,
    players,
    structuredClone(rawMap.predeployedUnits),
    UnitWrapper,
    0,
  );
}

export class MatchStore {
  private index = new Map<Match["id"], MatchWrapper>();

  createMatchAndIndex(rawMatch: Match, rawMap: WWMap) {
    const match = createMatch(rawMatch, rawMap);
    this.addToIndexes(match);
    return match;
  }

  private addToIndexes(match: MatchWrapper) {
    this.index.set(match.id, match);

    for (const player of match.getAllPlayers()) {
      playerMatchIndex.onPlayerJoin(player);
    }

    pageMatchIndex.addMatch(match);
  }

  async rebuild() {
    console.log("Rebuilding server state...");

    const rawMatches = await prisma.match.findMany({
      orderBy: { createdAt: "asc" },
      include: {
        map: true,
        Event: { orderBy: { index: "asc" } },
      },
    });

    for (const rawMatch of rawMatches) {
      let eventIndex: number | undefined;

      try {
        const match = createMatch(rawMatch, rawMatch.map);

        for (const { content, index } of rawMatch.Event) {
          eventIndex = index;
          applyMainEventToMatch(match, content);

          if (content.type === "move") {
            applySubEventToMatch(match, content);
          }
        }

        if (rawMatch.status === "finished") {
          match.status = "finished";
        }

        this.addToIndexes(match);
      } catch (error) {
        console.error(
          `Skipping unreplayable match ${rawMatch.id} at event ${eventIndex ?? "setup"}`,
          error,
        );
      }
    }

    console.log("Rebuilding server state done.");
  }

  get(matchId: Match["id"]) {
    return this.index.get(matchId);
  }

  removeMatchFromIndex(match: MatchWrapper) {
    this.index.delete(match.id);
  }
}

export const matchStore = new MatchStore();
