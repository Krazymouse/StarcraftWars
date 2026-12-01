import { deleteMatches } from "server/match-cleanup";
import {
  applySurrenderEvent,
  createSurrenderEvent,
} from "shared/match-logic/events/handlers/surrender";
import { TRPCError } from "@trpc/server";
import { emit } from "server/emitter/event-emitter";
import { serializeMatchMutation } from "server/match-mutations";
import { matchStore } from "server/match-store";
import { pageMatchIndex } from "server/page-match-index";
import { playerMatchIndex } from "server/player-match-index";
import { prisma } from "server/prisma/prisma-client";
import {
  applyMatchStartEvent,
  createMatchStartEvent,
} from "shared/match-logic/events/handlers/match-start";
import { armySchema } from "shared/schemas/army";
import { matchCommanderSchema } from "shared/schemas/co";
import { playerSlotForUnitsSchema } from "shared/schemas/player-slot";
import { positionSchema } from "shared/schemas/position";
import type { NonStoredEvent } from "shared/types/events";
import type { PlayerInMatch } from "shared/types/server-match-state";
import type { MatchWrapper } from "shared/wrappers/match";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";
import { z } from "zod";
import {
  matchBaseProcedure,
  playerBaseProcedure,
  playerInMatchBaseProcedure,
  publicBaseProcedure,
  router,
} from "../trpc/trpc-setup";
import { createMatchProcedure } from "./match/create";
import { renderUnitForClient, starcraftViewForTeam } from "./match/starcraft-view";
import {
  getMatchMember,
  matchToFrontend,
  throwIfMatchNotInSetupState,
  validateMatchCommander,
} from "./match/util";

function emitSetupEvent(match: MatchWrapper, event: NonStoredEvent) {
  for (const player of match.getAllPlayers()) {
    emit(player.data.id, event);
  }
}

function removeFromTeam(player: PlayerInMatchWrapper) {
  const { match, team } = player;
  team.players = team.players.filter((member) => member !== player);

  if (team.players.length === 0) {
    match.teams = match.teams.filter((candidate) => candidate !== team);
  }
}

async function cancelSetupMatch(match: MatchWrapper) {
  await deleteMatches({ id: match.id, status: "setup" });
  match.status = "finished";
  pageMatchIndex.removeMatch(match);
  matchStore.removeMatchFromIndex(match);

  for (const player of match.getAllPlayers()) {
    playerMatchIndex.onPlayerLeave(player);
    emit(player.data.id, { type: "match-canceled", matchId: match.id });
  }
}

export const matchRouter = router({
  create: createMatchProcedure,

  getAll: publicBaseProcedure
    .input(z.object({ pageNumber: z.number().int().nonnegative() }))
    .query(({ input: { pageNumber } }) => pageMatchIndex.getPage(pageNumber).map(matchToFrontend)),

  getPlayerMatches: playerBaseProcedure.query(
    ({ ctx: { currentPlayer } }) =>
      playerMatchIndex.getPlayerMatches(currentPlayer.id)?.map(matchToFrontend) ?? [],
  ),

  full: matchBaseProcedure.query(({ ctx: { match, currentPlayer } }) => {
    const team = match.isStarcraft() ? getMatchMember(match, currentPlayer.id).team : undefined;

    const view =
      team === undefined
        ? {
            revision: 0,
            changeableTiles: match.changeableTiles,
            units: match.units.map(renderUnitForClient),
            players: match.getAllPlayers().map((player) => player.data),
            status: match.status,
            turn: match.turn,
          }
        : starcraftViewForTeam(match, team);

    return {
      id: match.id,
      leagueType: match.leagueType,
      ...view,
      currentWeather: match.getCurrentWeather(),
      result: match.result,
      map:
        team !== undefined && match.isFogOfWar()
          ? {
              ...match.map.data,
              predeployedUnits: [],
              tiles: match.map.data.tiles.map((row) =>
                row.map((tile) =>
                  "playerSlot" in tile ? { ...tile, playerSlot: -1 as const } : tile,
                ),
              ),
            }
          : match.map.data,
      rules: match.rules,
    };
  }),

  join: matchBaseProcedure
    .input(
      z.object({
        selectedCO: matchCommanderSchema,
        playerSlot: playerSlotForUnitsSchema.nullable(),
      }),
    )
    .mutation(({ input, ctx: { currentPlayer, match } }) =>
      serializeMatchMutation(match, async () => {
        throwIfMatchNotInSetupState(match);
        validateMatchCommander(match.isStarcraft(), input.selectedCO);

        if (match.getPlayerById(currentPlayer.id) !== undefined) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "You've already joined this match" });
        }

        const players = match.getAllPlayers().map((player) => player.data);
        const slots = Array.from({ length: match.map.data.numberOfPlayers }, (_, index) => index);
        const slot =
          input.playerSlot ?? slots.find((index) => match.getPlayerBySlot(index) === undefined);
        const armies = armySchema.options.filter(
          (army) => !players.some((player) => player.army === army),
        );

        if (
          slot === undefined ||
          slot >= slots.length ||
          match.getPlayerBySlot(slot) !== undefined ||
          armies.length === 0
        ) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "No available slot for this player",
          });
        }

        const newPlayer: PlayerInMatch = {
          id: currentPlayer.id,
          slot,
          ready: false,
          coId: input.selectedCO,
          funds: match.isStarcraft() ? (match.rules.startingFunds ?? 0) : 10000,
          ...(match.isStarcraft() ? { research: [] } : {}),
          timesPowerUsed: 0,
          powerMeter: 0,
          status: "alive",
          hasCurrentTurn: false,
          army: armies[Math.floor(Math.random() * armies.length)],
          COPowerState: "no-power",
          name: currentPlayer.name,
        };

        await prisma.match.update({
          where: { id: match.id },
          data: { playerState: [...players, newPlayer] },
        });

        playerMatchIndex.onPlayerJoin(match.addUnwrappedPlayer(newPlayer));
        emitSetupEvent(match, { type: "player-joined", matchId: match.id, playerId: newPlayer.id });
      }),
    ),

  leave: matchBaseProcedure.mutation(({ ctx: { match, currentPlayer } }) =>
    serializeMatchMutation(match, async () => {
      throwIfMatchNotInSetupState(match);
      const player = getMatchMember(match, currentPlayer.id);
      const remaining = match.getAllPlayers().filter((member) => member !== player);

      if (remaining.length === 0) {
        await cancelSetupMatch(match);
        return;
      }

      const playerState = remaining.map((member, index) =>
        player.data.isHost === true && index === 0
          ? { ...member.data, isHost: true as const }
          : member.data,
      );
      await prisma.match.update({ where: { id: match.id }, data: { playerState } });
      remaining.forEach((member, index) => {
        member.data = playerState[index];
      });

      removeFromTeam(player);
      playerMatchIndex.onPlayerLeave(player);
      emitSetupEvent(match, { type: "player-left", matchId: match.id, playerId: player.data.id });
    }),
  ),

  cancel: matchBaseProcedure.mutation(({ ctx: { match, currentPlayer } }) =>
    serializeMatchMutation(match, async () => {
      throwIfMatchNotInSetupState(match);

      if (getMatchMember(match, currentPlayer.id).data.isHost !== true) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only the host can cancel this match" });
      }

      await cancelSetupMatch(match);
    }),
  ),

  surrender: matchBaseProcedure.mutation(({ ctx: { match, currentPlayer } }) =>
    serializeMatchMutation(match, async () => {
      const player = getMatchMember(match, currentPlayer.id);

      if (match.status !== "playing" || player.data.status !== "alive") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Only an active player can surrender an ongoing match",
        });
      }

      const event = createSurrenderEvent(player);
      const finished =
        event.winningTeamPlayerIds !== undefined || event.handoff?.starcraftCrystalVictory === true;
      await prisma.$transaction(async (tx) => {
        if (finished) {
          await tx.match.update({
            where: { id: match.id, status: "playing" },
            data: { status: "finished" },
          });
        }

        await tx.event.create({ data: { matchId: match.id, content: event } });
      });
      applySurrenderEvent(match, event);

      for (const member of match.getAllPlayers()) {
        emit(member.data.id, {
          type: "match-updated",
          finished,
          matchId: match.id,
        });
      }
    }),
  ),

  setReady: playerInMatchBaseProcedure
    .input(z.object({ readyState: z.boolean() }))
    .mutation(({ input, ctx: { match, currentPlayer } }) =>
      serializeMatchMutation(match, async () => {
        throwIfMatchNotInSetupState(match);
        const player = getMatchMember(match, currentPlayer.id);
        const players = match.getAllPlayers();
        const shouldStart =
          players.length === match.map.data.numberOfPlayers &&
          players.every(
            (member) => (member === player ? input.readyState : member.data.ready) === true,
          );
        const playerState = players.map((member) => ({
          ...member.data,
          ...(member === player ? { ready: input.readyState } : {}),
          ...(shouldStart ? { hasCurrentTurn: member.data.slot === 0 } : {}),
        }));

        if (!shouldStart) {
          await prisma.match.update({ where: { id: match.id }, data: { playerState } });

          player.data.ready = input.readyState;
          emitSetupEvent(match, {
            matchId: match.id,
            type: "player-changed-ready-status",
            playerId: player.data.id,
            ready: input.readyState,
          });
          return;
        }

        const event = createMatchStartEvent(match);
        await prisma.$transaction([
          prisma.event.create({ data: { content: event, matchId: match.id } }),
          prisma.match.update({
            where: { id: match.id },
            data: { playerState, status: "playing" },
          }),
        ]);

        players.forEach((member, index) => {
          member.data = playerState[index];
        });
        match.status = "playing";
        applyMatchStartEvent(match);

        for (const member of players) {
          emit(member.data.id, { ...event, matchId: match.id, teamIndex: member.team.index });
        }
      }),
    ),

  switchOptions: playerInMatchBaseProcedure
    .input(
      z.object({
        selectedCO: matchCommanderSchema.optional(),
        selectedArmy: armySchema.optional(),
        selectedSlot: playerSlotForUnitsSchema.optional(),
      }),
    )
    .mutation(({ input, ctx: { match, currentPlayer } }) =>
      serializeMatchMutation(match, async () => {
        throwIfMatchNotInSetupState(match);
        const player = getMatchMember(match, currentPlayer.id);
        const newPlayerData: PlayerInMatch = {
          ...player.data,
          coId: input.selectedCO ?? player.data.coId,
          army: input.selectedArmy ?? player.data.army,
          slot: input.selectedSlot ?? player.data.slot,
        };

        validateMatchCommander(match.isStarcraft(), newPlayerData.coId);

        const players = match.getAllPlayers();
        const otherPlayers = players.filter((candidate) => candidate !== player);

        if (otherPlayers.some(({ data }) => data.army === newPlayerData.army)) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Color is already picked by another player",
          });
        }

        if (
          newPlayerData.slot >= match.map.data.numberOfPlayers ||
          otherPlayers.some(({ data }) => data.slot === newPlayerData.slot)
        ) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Player slot is unavailable" });
        }

        await prisma.match.update({
          where: { id: match.id },
          data: {
            playerState: players.map((member) => (member === player ? newPlayerData : member.data)),
          },
        });

        if (match.rules.teamMapping[newPlayerData.slot] !== player.team.index) {
          removeFromTeam(player);
          match.addUnwrappedPlayer(newPlayerData);
        } else {
          player.data = newPlayerData;
        }

        const eventDetails = { matchId: match.id, playerId: newPlayerData.id };

        if (input.selectedCO !== undefined) {
          emitSetupEvent(match, {
            ...eventDetails,
            type: "player-picked-co",
            coId: input.selectedCO,
          });
        }

        if (input.selectedArmy !== undefined) {
          emitSetupEvent(match, {
            ...eventDetails,
            type: "player-picked-army",
            army: input.selectedArmy,
          });
        }

        if (input.selectedSlot !== undefined) {
          emitSetupEvent(match, {
            ...eventDetails,
            type: "player-picked-slot",
            slot: input.selectedSlot,
          });
        }
      }),
    ),

  adminUnwaitUnit: matchBaseProcedure
    .input(z.object({ position: positionSchema }))
    .mutation(({ input, ctx }) => {
      if (ctx.match.isStarcraft() || ctx.match.status !== "playing") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Unit readiness is controlled by turns",
        });
      }

      const unit = ctx.match.getUnitOrThrow(input.position);

      if (unit.data.isReady) {
        throw new TRPCError({ message: "Unit is already ready (unwaited)", code: "BAD_REQUEST" });
      }

      unit.data.isReady = true;
    }),
});
