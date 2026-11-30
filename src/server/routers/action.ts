import { TRPCError } from "@trpc/server";
import { observable } from "@trpc/server/observable";
import { emit, subscribe } from "server/emitter/event-emitter";
import { serializeMatchMutation } from "server/match-mutations";
import { prisma } from "server/prisma/prisma-client";
import { DispatchableError } from "shared/DispatchedError";
import {
  prepareStarcraftAction,
  validateMainActionAndToEvent,
  validateSubActionAndToEvent,
} from "shared/match-logic/events/action-to-event";
import {
  applyMainEventToMatch,
  applySubEventToMatch,
} from "shared/match-logic/events/apply-event-to-match";
import { mainActionSchema } from "shared/schemas/action";
import { getFinalPositionSafe } from "shared/schemas/position";
import type {
  Emittable,
  EmittableEvent,
  MainEventsWithoutSubEvents,
  MainEventWithSubEvents,
  SubEvent,
} from "shared/types/events";
import { isStarcraftFinalElimination } from "shared/starcraft/actions";
import type { MatchWrapper } from "shared/wrappers/match";
import { mainEventToEmittables } from "../../shared/match-logic/events/event-to-emittable";
import { updateMoveVision } from "../../shared/match-logic/events/handlers/move";
import { fillDiscoveredUnitsAndProperties } from "../../shared/match-logic/events/vision-update";
import { matchBaseProcedure, playerInMatchBaseProcedure, router } from "../trpc/trpc-setup";
import { visibleDamage, visibleImpact, visibleMovement } from "./match/battlefield-animation";
import { diffStarcraftView, starcraftViewForTeam } from "./match/starcraft-view";

const attachSubEvent = (
  mainEventWithoutSubEvent: MainEventsWithoutSubEvents,
  subEvent: SubEvent,
): MainEventWithSubEvents => {
  if (mainEventWithoutSubEvent.type === "move") {
    return {
      ...mainEventWithoutSubEvent,
      subEvent,
    };
  }

  return mainEventWithoutSubEvent;
};

function emitActionEvents(match: MatchWrapper, events: (EmittableEvent | undefined)[]) {
  for (const event of events) {
    if (event === undefined) {
      continue;
    }

    const team = match.teams.find((candidate) => candidate.index === event.teamIndex);

    for (const player of team?.players ?? []) {
      emit(player.data.id, { ...event, matchId: match.id });
    }
  }
}

async function persistStarcraftAction(match: MatchWrapper, event: MainEventWithSubEvents) {
  const subEvent = event.type === "move" ? event.subEvent : undefined;
  const eliminatedSlot =
    subEvent?.type === "attack"
      ? subEvent.starcraft?.eliminatedSlot
      : subEvent?.type === "ability"
        ? subEvent.starcraftCapture?.eliminatedSlot
        : subEvent?.type === "starcraftAbility"
          ? subEvent.eliminatedSlot
          : undefined;
  const endsMatch =
    (eliminatedSlot !== undefined && isStarcraftFinalElimination(match, eliminatedSlot)) ||
    (event.type === "passTurn" && event.turns.some((turn) => turn.starcraftCrystalVictory)) ||
    (subEvent?.type === "attack" && subEvent.starcraft?.handoff?.starcraftCrystalVictory === true);
  const mover = event.type === "move" ? match.getUnitOrThrow(event.path[0]) : undefined;
  const before = match.teams.map((team) => ({
    team,
    view: structuredClone(starcraftViewForTeam(match, team)),
    movement:
      event.type === "move" && mover !== undefined
        ? visibleMovement(event, mover, team)
        : undefined,
  }));

  const saveEvent = prisma.event.create({ data: { matchId: match.id, content: event } });

  if (endsMatch) {
    await prisma.$transaction([
      saveEvent,
      prisma.match.update({ where: { id: match.id }, data: { status: "finished" } }),
    ]);
  } else {
    await saveEvent;
  }

  // Resolve presentation against the positions and HP immediately before damage.
  const powerDamage =
    event.type === "coPower" ? before.map(({ team }) => visibleDamage(event, team)) : undefined;
  applyMainEventToMatch(match, event);
  const damageGroups = powerDamage ?? before.map(({ team }) => visibleDamage(event, team));
  const impacts = before.map(({ team }) => visibleImpact(event, team));

  if (event.type === "move") {
    applySubEventToMatch(match, event);
  }

  before.forEach(({ team, view, movement }, index) => {
    const impact = impacts[index];
    const groups = damageGroups[index];
    const damage = groups !== undefined && groups.length > 0 ? groups : undefined;
    const animation =
      movement === undefined && impact === undefined && damage === undefined
        ? undefined
        : { movement, impact, damage };
    const update = diffStarcraftView(view, starcraftViewForTeam(match, team), animation);

    if (update !== undefined) {
      team.boardRevision = update.revision;

      for (const player of team.players) {
        emit(player.data.id, { matchId: match.id, type: "starcraft-state-changed", update });
      }
    }

    team.vision?.getDiscoveredPositionsAndClear();
    team.vision?.getUndiscoveredPositionsAndClear();
  });
}

function validateAction<T>(validate: () => T): T {
  try {
    return validate();
  } catch (error) {
    if (error instanceof DispatchableError) {
      throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
    }

    throw error;
  }
}

export const actionRouter = router({
  send: playerInMatchBaseProcedure
    .input(mainActionSchema)
    .mutation(({ input, ctx: { match, currentPlayer } }) =>
      serializeMatchMutation(match, async () => {
        if (match.status !== "playing") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "The match must be playing" });
        }

        const turnPlayer = match.getCurrentTurnPlayer();

        if (turnPlayer.data.id !== currentPlayer.id || turnPlayer.data.status !== "alive") {
          throw new TRPCError({ code: "FORBIDDEN", message: "It's not your turn" });
        }

        if (match.isStarcraft()) {
          const event = validateAction(() => prepareStarcraftAction(match, input));
          await persistStarcraftAction(match, event);
          return;
        }

        const mainEventWithoutSubEvent = validateAction(() =>
          validateMainActionAndToEvent(match, input),
        );

        if (mainEventWithoutSubEvent.type === "build") {
          await prisma.event.create({
            data: { matchId: match.id, content: mainEventWithoutSubEvent },
          });
          applyMainEventToMatch(match, mainEventWithoutSubEvent);
          const events = mainEventToEmittables(match, mainEventWithoutSubEvent);
          fillDiscoveredUnitsAndProperties(match, events);
          emitActionEvents(match, events);
          return;
        }
        /**
         * EXTREMELY IMPORTANT! This order MUST be followed, otherwise some things may not have required information:
         * 1. Move action to event
         * 2. Apply move event to match
         * 3. Sub action to event
         * 4. Sub event to emittable sub events
         * 5. Move event to emittable move events
         * 6. Update move event vision
         * 7. Apply sub event to match and update sub event vision
         * 8. Add new discovered info (vision) to emittable events
         * 9. Emit emittable events
         * 10. Save event
         */

        // if there was a trap or join/load, the default subEvent is "wait" (check must be done before moving the unit)
        const isJoinOrLoad =
          mainEventWithoutSubEvent.type === "move" &&
          match.getUnit(getFinalPositionSafe(mainEventWithoutSubEvent.path)) !== undefined &&
          getFinalPositionSafe(mainEventWithoutSubEvent.path) !== mainEventWithoutSubEvent.path[0];

        /* 2. Apply move event to match */
        applyMainEventToMatch(match, mainEventWithoutSubEvent);

        /**
         * TODO important!
         * we must try-catch the subEvent generation and applying
         * and then apply the "wait" subEvent as a fallback.
         * otherwise bugs or invalid moves would cause a desync
         * between server match state and database/client state
         * because we stop about here and don't store/emit.
         */

        let emittableEvents: (EmittableEvent | undefined)[]; // undefined means that team doesn't receive the event

        // having this subEvent variable is shitty code but it's type-safe and good enough for now.
        let subEvent: SubEvent = { type: "wait" };

        if (mainEventWithoutSubEvent.type === "move" && input.type === "move") {
          // second condition is only needed for type-gating input event

          /* 3. Sub action to event */
          const mainEventWithSubEvent: MainEventWithSubEvents = {
            ...mainEventWithoutSubEvent,
            subEvent: {
              type: "wait",
            },
          };

          if (!mainEventWithoutSubEvent.trap && !isJoinOrLoad) {
            mainEventWithSubEvent.subEvent = validateSubActionAndToEvent(match, input);
          }

          /* 4. Sub event to emittable sub events (done inside, first)*/
          /* 5. Move event to emittable move events */
          emittableEvents = mainEventToEmittables(match, mainEventWithSubEvent);

          /* 6. Update move event vision */
          updateMoveVision(match, mainEventWithSubEvent);

          /* 7. Apply sub event to match and update sub event vision */
          applySubEventToMatch(match, mainEventWithSubEvent);
          subEvent = mainEventWithSubEvent.subEvent;
        } else {
          emittableEvents = mainEventToEmittables(match, mainEventWithoutSubEvent);
        }

        /* 8. Update move vision (and add new vision in general to emittable events) */
        fillDiscoveredUnitsAndProperties(match, emittableEvents);

        /* 9. Emit emittable events */
        emitActionEvents(match, emittableEvents);

        /* 10. Save event */
        // const eventOnDB = await prisma.event.create({
        await prisma.event.create({
          data: {
            matchId: input.matchId,
            content: attachSubEvent(mainEventWithoutSubEvent, subEvent),
          },
        });

        // TODO we still need something like the following to handle timeout eliminations.

        // if (playerEliminatedEvent !== null) {
        //   applyMainEventToMatch(match, playerEliminatedEvent);

        //   const eliminationEventOnDB = await prisma.event.create({
        //     data: {
        //       content: playerEliminatedEvent,
        //       matchId: match.id
        //     }
        //   })

        //   const emittableEliminationEvent: EmittableEvent = {
        //     ...playerEliminatedEvent,
        //     matchId: match.id,
        //     index: eliminationEventOnDB.index
        //   }

        //   emit(emittableEliminationEvent)
        // }
      }),
    ),
  onEvent: matchBaseProcedure.subscription(({ ctx: { match, currentPlayer } }) =>
    observable<Emittable>((emit) => subscribe(match.id, currentPlayer.id, emit.next)),
  ),
  // TODO create procedure for anonymous users to observe games
  // (they get their own special "-1" team or something)
});
