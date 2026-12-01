import { TRPCError } from "@trpc/server";
import { matchStore } from "server/match-store";
import { prisma } from "server/prisma/prisma-client";
import { mapMiddleware } from "server/trpc/middleware/map";
import { playerBaseProcedure } from "server/trpc/trpc-setup";
import { armySchema } from "shared/schemas/army";
import { matchCommanderSchema } from "shared/schemas/co";
import { starcraftRuleset } from "shared/schemas/game-version";
import { matchRulesSchema } from "shared/schemas/match-rules";
import type { PropertyTile } from "shared/schemas/tile";
import { crystalVictoryCount } from "shared/starcraft/crystals";
import { z } from "zod";
import { matchToFrontend, validateMatchCommander } from "./util";

export const createMatchProcedure = playerBaseProcedure
  .input(
    z.object({
      rules: matchRulesSchema,
      mapId: z.string(),
      selectedCO: matchCommanderSchema.optional(),
    }),
  )
  .use(mapMiddleware)
  .mutation(async ({ input: { rules, selectedCO }, ctx }) => {
    const isStarcraft = rules.ruleset === starcraftRuleset;
    const coId =
      selectedCO ??
      (isStarcraft
        ? { name: "raynor", version: starcraftRuleset }
        : { name: "andy", version: "AW2" });

    validateMatchCommander(isStarcraft, coId);

    const crystals = ctx.map.tiles
      .flat()
      .filter((tile): tile is PropertyTile => tile.type === "crystal");

    if (crystals.length > 0) {
      if (!isStarcraft) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Crystal maps require StarCraft" });
      }

      if (
        crystals.length !== crystalVictoryCount ||
        crystals.some((tile) => tile.playerSlot !== -1)
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "A Crystal map must start with three neutral Crystals",
        });
      }
    }

    if (isStarcraft) {
      const { numberOfPlayers, predeployedUnits } = ctx.map;

      if (predeployedUnits.length > 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "StarCraft matches require a production-only map",
        });
      }

      const width = ctx.map.tiles[0]?.length ?? 0;

      if (width === 0 || ctx.map.tiles.some((row) => row.length !== width)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "StarCraft requires a rectangular map",
        });
      }

      if (
        numberOfPlayers < 2 ||
        numberOfPlayers > armySchema.options.length ||
        rules.teamMapping.length !== numberOfPlayers ||
        new Set(rules.teamMapping).size < 2
      ) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid StarCraft team settings" });
      }

      if (
        rules.gameVersion !== undefined ||
        rules.weatherSetting !== "clear" ||
        rules.labUnitTypes.length !== 0 ||
        !Number.isSafeInteger(rules.fundsPerProperty) ||
        rules.fundsPerProperty < 0
      ) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid StarCraft rules settings" });
      }
    }

    const matchOnDB = await prisma.match.create({
      data: {
        status: "setup",
        leagueType: "standard",
        playerState: [
          {
            slot: 0,
            hasCurrentTurn: true,
            id: ctx.currentPlayer.id,
            name: ctx.currentPlayer.name,
            ready: false,
            isHost: true,
            coId,
            status: "alive",
            funds: isStarcraft ? (rules.startingFunds ?? 0) : 0,
            ...(isStarcraft ? { research: [] } : {}),
            powerMeter: 0,
            timesPowerUsed: 0,
            army: "orange-star",
            COPowerState: "no-power",
          },
        ],
        map: {
          connect: {
            id: ctx.map.id,
          },
        },
        rules,
      },
    });

    const match = matchStore.createMatchAndIndex(matchOnDB, ctx.map);
    return matchToFrontend(match);
  });
