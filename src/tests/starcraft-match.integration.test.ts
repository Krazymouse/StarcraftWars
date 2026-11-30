import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { MatchStore } from "server/match-store";
import { prisma } from "server/prisma/prisma-client";
import { appRouter } from "server/routers/app";
import type { Position } from "shared/schemas/position";
import { starcraftRuleset } from "shared/schemas/game-version";
import type { MatchRules } from "shared/schemas/match-rules";
import type { Tile } from "shared/schemas/tile";
import { applyStarcraftBoardUpdate } from "shared/types/battlefield";
import type { Emittable } from "shared/types/events";

void test(
  "StarCraft production is authorized, persisted once, and replayed through a finished match",
  { skip: process.env.STARCRAFT_TEST_DATABASE !== "1" },
  async (context) => {
    context.after(() => prisma.$disconnect());

    const fixtureName = `starcraft-test-${randomUUID()}`;
    const user = await prisma.user.create({
      data: {
        name: fixtureName,
        identities: {
          create: ["Raynor", "Artanis", "Spectator"].map((name) => ({
            name: `${fixtureName}-${name}`,
            displayName: name,
          })),
        },
      },
      include: { identities: { orderBy: { displayName: "desc" } } },
    });
    const raynor = user.identities.find((player) => player.displayName === "Raynor")!;
    const artanis = user.identities.find((player) => player.displayName === "Artanis")!;
    const spectator = user.identities.find((player) => player.displayName === "Spectator")!;

    const tiles: Tile[][] = Array.from({ length: 3 }, () =>
      Array.from({ length: 8 }, () => ({ type: "plain", variant: "normal" })),
    );
    tiles[0][0] = { type: "base", playerSlot: 0 };
    tiles[0][1] = { type: "port", playerSlot: 0 };
    tiles[0][2] = { type: "airport", playerSlot: 0 };
    tiles[0][3] = { type: "lab", playerSlot: 0 };
    tiles[2][5] = { type: "base", playerSlot: 1 };
    tiles[2][6] = { type: "port", playerSlot: 1 };
    tiles[2][7] = { type: "airport", playerSlot: 1 };

    const map = await prisma.wWMap.create({
      data: { name: fixtureName, numberOfPlayers: 2, tiles, predeployedUnits: [] },
    });
    const auth = appRouter.createCaller({
      session: {
        user: { ...{ id: user.id }, name: fixtureName },
        expires: new Date(Date.now() + 60000).toISOString(),
      },
      req: undefined,
      res: undefined,
    });

    const rules: MatchRules = {
      ruleset: starcraftRuleset,
      fogOfWar: true,
      startingFunds: 500,
      fundsPerProperty: 50,
      bannedUnitTypes: [],
      labUnitTypes: [],
      unitCapPerPlayer: 2,
      captureLimit: 50,
      dayLimit: 50,
      weatherSetting: "clear",
      teamMapping: [4, 2],
    };
    await assert.rejects(
      auth.match.create({
        mapId: map.id,
        playerId: raynor.id,
        rules,
        selectedCO: { name: "andy", version: "AW2" },
      }),
      /Commander belongs to a different ruleset/,
    );

    const { id: matchId } = await auth.match.create({ mapId: map.id, playerId: raynor.id, rules });

    try {
      const raynorInput = { matchId, playerId: raynor.id };
      const artanisInput = { matchId, playerId: artanis.id };
      const marine = {
        ...raynorInput,
        type: "build",
        unitType: "marine",
        position: [0, 0],
      } as const;
      const marineAction = { ...marine, position: [0, 0] as [number, number] };

      await assert.rejects(auth.action.send(marineAction), /match must be playing/);
      await assert.rejects(
        auth.match.join({
          ...artanisInput,
          playerSlot: null,
          selectedCO: { name: "andy", version: "AW2" },
        }),
        /Commander belongs to a different ruleset/,
      );

      await auth.match.join({
        ...artanisInput,
        playerSlot: null,
        selectedCO: { name: "raynor", version: starcraftRuleset },
      });
      const mirror = await auth.match.full(artanisInput);
      assert.ok(mirror.players.every((player) => player.coId.name === "raynor"));
      const artanisColor = mirror.players.find((player) => player.id === artanis.id)?.army;
      const raynorColor = mirror.players.find((player) => player.id === raynor.id)?.army;
      assert.notEqual(artanisColor, raynorColor);
      await auth.match.switchOptions({
        ...artanisInput,
        selectedCO: { name: "artanis", version: starcraftRuleset },
      });

      const ownEvents: Emittable[] = [];
      const enemyEvents: Emittable[] = [];
      const raynorEvents = (await auth.action.onEvent(raynorInput)).subscribe({
        next: (event) => ownEvents.push(event),
      });
      const artanisEvents = (await auth.action.onEvent(artanisInput)).subscribe({
        next: (event) => enemyEvents.push(event),
      });

      try {
        await Promise.all([
          auth.match.setReady({ ...raynorInput, readyState: true }),
          auth.match.setReady({ ...artanisInput, readyState: true }),
        ]);
        const start = await auth.match.full(raynorInput);
        assert.equal(start.turn, 1);
        assert.ok(ownEvents.some((event) => event.type === "matchStart"));
        assert.ok(enemyEvents.some((event) => event.type === "matchStart"));
        const lobby = await auth.match.getPlayerMatches({ playerId: raynor.id });
        const card = lobby.find(({ id }) => id === matchId);
        assert.equal(card?.state, "playing");
        assert.equal(card?.turn, start.turn);
        assert.equal(start.players[0].funds, 700);
        assert.equal(start.players[1].funds, 0);
        assert.equal(start.players[1].army, artanisColor);
        assert.deepEqual(start.players[0].research, []);
        await assert.rejects(auth.match.full({ matchId, playerId: spectator.id }), /not a player/);

        await assert.rejects(
          auth.action.send({
            ...artanisInput,
            type: "build",
            unitType: "zealot",
            position: [5, 2],
          }),
          /not your turn/,
        );

        ownEvents.length = 0;
        enemyEvents.length = 0;
        const duplicateBuilds = await Promise.allSettled([
          auth.action.send(marineAction),
          auth.action.send(marineAction),
        ]);
        assert.deepEqual(duplicateBuilds.map((result) => result.status).sort(), [
          "fulfilled",
          "rejected",
        ]);

        const raynorState = await auth.match.full(raynorInput);
        assert.equal(raynorState.players[0].funds, 650);
        assert.equal(raynorState.units[0].type, "marine");
        const marineRenderId = raynorState.units[0].renderId;
        assert.ok(marineRenderId);
        assert.equal(raynorState.units[0].isReady, false);
        assert.equal((await auth.match.full(artanisInput)).units.length, 0);
        assert.equal(ownEvents.length, 1);
        const [buildUpdate] = ownEvents;
        assert.equal(buildUpdate.type, "starcraft-state-changed");
        assert.ok(buildUpdate.update);
        assert.deepEqual(buildUpdate.update.changedUnits, raynorState.units);
        assert.deepEqual(applyStarcraftBoardUpdate(start, buildUpdate.update), raynorState);
        assert.deepEqual(enemyEvents, []);
        await assert.rejects(
          auth.match.adminUnwaitUnit({ ...raynorInput, position: [0, 0] }),
          /controlled by turns/,
        );

        await auth.action.send({ ...raynorInput, type: "passTurn" });
        await assert.rejects(
          auth.action.send({
            ...artanisInput,
            type: "build",
            unitType: "observer",
            position: [7, 2],
          }),
          /unavailable at this facility/,
        );
        await auth.action.send({
          ...artanisInput,
          type: "build",
          unitType: "observer",
          position: [6, 2],
        });
        const artanisState = await auth.match.full(artanisInput);
        assert.equal(artanisState.turn, 1);
        assert.equal(artanisState.players[1].funds, 500);
        assert.equal(artanisState.units[0].type, "observer");
        assert.equal(artanisState.units[0].isReady, false);

        await auth.action.send({ ...artanisInput, type: "passTurn" });
        const raynorNextTurn = await auth.match.full(raynorInput);
        assert.equal(raynorNextTurn.turn, 2);
        assert.equal(raynorNextTurn.units[0].isReady, true);
        assert.equal(raynorNextTurn.players[0].funds, 850);

        const stored = await prisma.match.findUniqueOrThrow({
          where: { id: matchId },
          include: { Event: { orderBy: { index: "asc" } } },
        });
        assert.equal(stored.rules.ruleset, starcraftRuleset);
        assert.deepEqual(
          stored.playerState.map(({ funds }) => funds),
          [500, 500],
        );
        assert.deepEqual(
          stored.Event.map(({ content }) => content.type),
          ["matchStart", "build", "passTurn", "build", "passTurn"],
        );
        assert.deepEqual(stored.Event[1].content, {
          type: "build",
          unitType: "marine",
          position: [0, 0],
          cost: 50,
        });
        assert.deepEqual(stored.Event[3].content, {
          type: "build",
          unitType: "observer",
          position: [6, 2],
          cost: 150,
        });

        const reloaded = new MatchStore();
        await reloaded.rebuild();
        const liveReplay = reloaded.get(matchId)!;
        assert.equal(liveReplay.turn, raynorNextTurn.turn);
        assert.deepEqual(
          liveReplay.getAllPlayers().map((player) => player.data.funds),
          [850, 500],
        );
        assert.deepEqual(
          liveReplay.units.map((unit) => [unit.data.type, unit.data.isReady]),
          [
            ["marine", true],
            ["observer", false],
          ],
        );

        const researchAction = {
          ...raynorInput,
          type: "research" as const,
          researchId: "R008" as const,
          position: [3, 0] satisfies Position,
        };
        await assert.rejects(
          auth.action.send({ ...researchAction, playerId: artanis.id }),
          /not your turn/,
        );
        const purchases = await Promise.allSettled([
          auth.action.send(researchAction),
          auth.action.send(researchAction),
        ]);
        assert.deepEqual(purchases.map(({ status }) => status).sort(), ["fulfilled", "rejected"]);
        const bought = await auth.match.full(raynorInput);
        assert.deepEqual(bought.players[0].research, ["R008"]);
        assert.equal(bought.players[0].funds, 600);
        const opponentView = await auth.match.full(artanisInput);
        assert.deepEqual(opponentView.players[0].research, []);
        const purchaseEvents = await prisma.event.findMany({
          where: { matchId, content: { path: ["type"], equals: "research" } },
        });
        assert.deepEqual(
          purchaseEvents.map(({ content }) => content),
          [
            {
              type: "research",
              researchId: "R008",
              position: [3, 0],
              playerSlot: 0,
              cost: 250,
            },
          ],
        );

        const passRound = async () => {
          await auth.action.send({ ...raynorInput, type: "passTurn" });
          await auth.action.send({ ...artanisInput, type: "passTurn" });
        };

        const move = (path: Position[]) =>
          auth.action.send({ ...raynorInput, type: "move", path, subAction: { type: "wait" } });
        const attack = (position: Position) =>
          auth.action.send({
            ...raynorInput,
            type: "move",
            path: [position],
            subAction: { type: "attack", defenderPosition: [6, 2] },
          });

        await move([
          [0, 0],
          [1, 0],
          [2, 0],
          [2, 1],
        ]);
        await passRound();
        await move([
          [2, 1],
          [3, 1],
          [4, 1],
          [4, 2],
        ]);
        await passRound();
        assert.deepEqual(
          (await auth.match.full(raynorInput)).units.map((unit) => unit.type),
          ["marine"],
        );
        await assert.rejects(attack([4, 2]), /Cannot attack that target/);
        assert.equal((await auth.match.full(raynorInput)).units[0].isReady, true);
        await move([
          [4, 2],
          [5, 2],
        ]);
        await auth.action.send({
          ...raynorInput,
          type: "build",
          unitType: "battlecruiser",
          position: [2, 0],
        });
        await passRound();
        assert.ok(
          (await auth.match.full(raynorInput)).units.some((unit) => unit.type === "observer"),
        );
        const cruiserPath: Position[] = [
          [2, 0],
          [3, 0],
          [4, 0],
          [4, 1],
        ];
        const yamato = (path: Position[]) =>
          auth.action.send({
            ...raynorInput,
            type: "move",
            path,
            subAction: { type: "starcraftAbility", abilityId: "yamatoCannon", target: [6, 2] },
          });
        await assert.rejects(yamato(cruiserPath), /ability is unavailable/);
        await move(cruiserPath);
        await attack([5, 2]);
        await passRound();
        await assert.rejects(yamato([[4, 1]]), /ability is unavailable/);
        await passRound();
        await yamato([[4, 1]]);

        const finished = await auth.match.full(raynorInput);
        assert.equal(finished.status, "finished");
        assert.equal(finished.players[1].status, "routed");
        assert.equal(
          finished.units.find(({ type }) => type === "marine")?.renderId,
          marineRenderId,
        );
        assert.deepEqual(
          finished.units.map((unit) => unit.type),
          ["marine", "battlecruiser"],
        );
        assert.equal(
          (await prisma.match.findUniqueOrThrow({ where: { id: matchId } })).status,
          "finished",
        );
        await assert.rejects(
          auth.action.send({ ...raynorInput, type: "passTurn" }),
          /match must be playing/,
        );

        const finishedReplay = new MatchStore();
        await finishedReplay.rebuild();
        assert.equal(finishedReplay.get(matchId)?.status, "finished");
        assert.equal(finishedReplay.get(matchId)?.turn, finished.turn);
        assert.deepEqual(finishedReplay.get(matchId)?.getPlayerBySlot(0)?.data.research, ["R008"]);
        assert.equal(finishedReplay.get(matchId)?.getPlayerBySlot(1)?.data.status, "routed");
        assert.equal(finishedReplay.get(matchId)?.getUnit([4, 1])?.getEnergy(), 5);
      } finally {
        raynorEvents.unsubscribe();
        artanisEvents.unsubscribe();
      }
    } finally {
      await prisma.event.deleteMany({ where: { matchId } });
      await prisma.match.delete({ where: { id: matchId } });
      await prisma.wWMap.delete({ where: { id: map.id } });
      await prisma.player.deleteMany({ where: { userId: user.id } });
      await prisma.user.delete({ where: { id: user.id } });
    }
  },
);
