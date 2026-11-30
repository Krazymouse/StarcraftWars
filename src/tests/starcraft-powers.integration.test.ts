import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { MatchStore, matchStore } from "server/match-store";
import { prisma } from "server/prisma/prisma-client";
import { appRouter } from "server/routers/app";
import type { MainAction } from "shared/schemas/action";
import { starcraftRuleset } from "shared/schemas/game-version";
import type { MatchRules } from "shared/schemas/match-rules";
import type { Position } from "shared/schemas/position";
import type { Tile } from "shared/schemas/tile";
import type { Emittable } from "shared/types/events";

void test(
  "Orbital Command snapshots and Crystal victory persist through the match router and replay",
  { skip: process.env.STARCRAFT_TEST_DATABASE !== "1" },
  async (context) => {
    context.after(() => prisma.$disconnect());
    const name = `starcraft-powers-${randomUUID()}`;
    const user = await prisma.user.create({
      data: {
        name,
        identities: {
          create: ["raynor", "artanis"].map((commander) => ({
            name: `${name}-${commander}`,
            displayName: commander,
          })),
        },
      },
      include: { identities: true },
    });
    const raynor = user.identities.find(({ displayName }) => displayName === "raynor")!;
    const artanis = user.identities.find(({ displayName }) => displayName === "artanis")!;
    const crystals: Position[] = [
      [2, 1],
      [3, 1],
      [4, 1],
    ];
    const tiles: Tile[][] = Array.from({ length: 5 }, () =>
      Array.from({ length: 10 }, () => ({ type: "plain", variant: "normal" })),
    );
    tiles[1][1] = { type: "base", playerSlot: 0 };
    tiles[1][8] = { type: "airport", playerSlot: 1 };

    for (const [x, y] of crystals) {
      tiles[y][x] = { type: "crystal", playerSlot: -1 };
    }

    const map = await prisma.wWMap.create({
      data: { name, numberOfPlayers: 2, predeployedUnits: [], tiles },
    });
    context.after(async () => {
      await prisma.wWMap.delete({ where: { id: map.id } });
      await prisma.player.deleteMany({ where: { userId: user.id } });
      await prisma.user.delete({ where: { id: user.id } });
    });
    const auth = appRouter.createCaller({
      session: {
        user: { ...{ id: user.id }, name },
        expires: new Date(Date.now() + 60000).toISOString(),
      },
      req: undefined,
      res: undefined,
    });
    const rules: MatchRules = {
      ruleset: starcraftRuleset,
      startingFunds: 1000,
      fundsPerProperty: 50,
      fogOfWar: true,
      captureLimit: 50,
      dayLimit: 50,
      unitCapPerPlayer: 10,
      weatherSetting: "clear",
      bannedUnitTypes: [],
      labUnitTypes: [],
      teamMapping: [0, 1],
    };
    await assert.rejects(
      auth.match.create({
        mapId: map.id,
        playerId: raynor.id,
        rules: { ...rules, ruleset: undefined },
      }),
      /Crystal maps require StarCraft/,
    );
    const { id: matchId } = await auth.match.create({ mapId: map.id, playerId: raynor.id, rules });

    try {
      const raynorInput = { matchId, playerId: raynor.id };
      const artanisInput = { matchId, playerId: artanis.id };
      const sendRaynor = (action: MainAction) => auth.action.send({ ...raynorInput, ...action });
      const sendArtanis = (action: MainAction) => auth.action.send({ ...artanisInput, ...action });
      const superPower = { type: "coPower", isSuper: true } as const;
      const passTurn = { type: "passTurn" } as const;
      await auth.match.join({
        ...artanisInput,
        selectedCO: { version: starcraftRuleset, name: "artanis" },
        playerSlot: 1,
      });

      // Save a charged meter in this fixture's initial player state to exercise the power in two turns.
      matchStore.get(matchId)!.getPlayerBySlot(0)!.data.powerMeter = 1800;
      await auth.match.setReady({ ...raynorInput, readyState: true });
      await auth.match.setReady({ ...artanisInput, readyState: true });
      await sendRaynor({ type: "build", unitType: "marine", position: [1, 1] });
      await sendRaynor(passTurn);
      await sendArtanis({ type: "build", unitType: "tempest", position: [8, 1] });
      await sendArtanis(passTurn);
      const before = await auth.match.full(raynorInput);
      assert.deepEqual(
        before.units.map(({ type }) => type),
        ["marine"],
      );

      const ownEvents: Emittable[] = [];
      const enemyEvents: Emittable[] = [];
      const ownSub = (await auth.action.onEvent(raynorInput)).subscribe({
        next: (event) => ownEvents.push(event),
      });
      const enemySub = (await auth.action.onEvent(artanisInput)).subscribe({
        next: (event) => enemyEvents.push(event),
      });

      try {
        await assert.rejects(sendArtanis(superPower), /not your turn/);
        await assert.rejects(
          sendRaynor({ ...superPower, target: [3, 1] }),
          /activates without a target/,
        );
        const activations = await Promise.allSettled([
          sendRaynor(superPower),
          sendRaynor(superPower),
        ]);
        assert.deepEqual(activations.map(({ status }) => status).sort(), ["fulfilled", "rejected"]);
        assert.equal(ownEvents.length, 1);
        assert.equal(enemyEvents.length, 1);
        const [ownPower] = ownEvents;
        const [enemyPower] = enemyEvents;
        assert.equal(ownPower.type, "starcraft-state-changed");
        assert.equal(enemyPower.type, "starcraft-state-changed");
        assert.ok(ownPower.update?.changedPlayers[0]?.starcraftScan?.awaitingDeployment);
        assert.equal(enemyPower.update?.changedPlayers[0]?.starcraftScan, undefined);
        assert.ok(ownPower.update.changedUnits.some(({ type }) => type === "tempest"));
        assert.deepEqual(enemyPower.update?.changedUnits, []);
      } finally {
        ownSub.unsubscribe();
        enemySub.unsubscribe();
      }

      const scanned = await auth.match.full(raynorInput);
      assert.deepEqual(scanned.players[0].starcraftScan, {
        center: [7, 1],
        sideLength: 3,
        awaitingDeployment: true,
      });
      assert.equal(scanned.players[0].powerMeter, 0);
      assert.equal(scanned.players[0].timesPowerUsed, 1);
      assert.deepEqual(
        scanned.units.map(({ type }) => type),
        ["marine", "tempest"],
      );
      const opponent = await auth.match.full(artanisInput);
      assert.equal(opponent.players[0].starcraftScan, undefined);
      assert.equal(opponent.players[0].COPowerState, "super-co-power");
      assert.deepEqual(
        opponent.units.map(({ type }) => type),
        ["tempest"],
      );
      await assert.rejects(
        sendRaynor({ type: "starcraftDeploy", target: [9, 4] }),
        /visible deployment center/,
      );
      await assert.rejects(sendRaynor(passTurn), /pending Orbital Command/);

      const pendingReplay = new MatchStore();
      await pendingReplay.rebuild();
      assert.deepEqual(
        pendingReplay.get(matchId)?.getPlayerBySlot(0)?.data.starcraftScan,
        scanned.players[0].starcraftScan,
      );

      await sendRaynor({ type: "starcraftDeploy", target: [3, 1] });
      const deployed = await auth.match.full(raynorInput);
      assert.equal(deployed.players[0].starcraftScan?.awaitingDeployment, false);
      assert.equal(deployed.players[0].funds, before.players[0].funds);
      assert.equal(deployed.units.filter((unit) => unit.type === "marine").length, 6);

      for (let round = 0; round < 2; round++) {
        for (const position of crystals) {
          await sendRaynor({ type: "move", path: [position], subAction: { type: "ability" } });
        }

        await sendRaynor(passTurn);
        assert.equal((await auth.match.full(raynorInput)).status, "playing");
        await sendArtanis(passTurn);
      }

      const finished = await auth.match.full(raynorInput);
      assert.equal(finished.status, "finished");
      assert.equal(finished.players[1].status, "crystals-lost");
      assert.equal(finished.players[0].starcraftScan, undefined);
      const stored = await prisma.match.findUniqueOrThrow({
        where: { id: matchId },
        include: { Event: { orderBy: { index: "asc" } } },
      });
      assert.equal(stored.status, "finished");
      assert.deepEqual(
        stored.Event.filter(({ content }) => content.type === "coPower").map(
          ({ content }) => content,
        ),
        [
          {
            type: "coPower",
            isSuper: true,
            starcraft: {
              cost: 1800,
              effect: { type: "scanAndDeploy", center: [7, 1], sideLength: 3 },
            },
          },
        ],
      );
      assert.deepEqual(
        stored.Event.find(({ content }) => content.type === "starcraftDeploy")?.content,
        {
          type: "starcraftDeploy",
          unitType: "marine",
          target: [3, 1],
          positions: [
            [3, 1],
            [4, 1],
            [2, 1],
            [3, 2],
            [3, 0],
          ],
        },
      );
      const finalEvent = stored.Event.at(-1)?.content;
      assert.ok(finalEvent?.type === "passTurn" && finalEvent.turns[0].starcraftCrystalVictory);
      await assert.rejects(sendRaynor(passTurn), /match must be playing/);

      const replay = new MatchStore();
      await replay.rebuild();
      const restored = replay.get(matchId)!;
      assert.equal(restored.status, "finished");
      assert.equal(restored.getPlayerBySlot(1)?.data.status, "crystals-lost");
      assert.equal(restored.getUnit([8, 1])?.data.type, "tempest");
      assert.equal(restored.getPlayerBySlot(0)?.getUnits().length, 6);
      assert.deepEqual(
        restored.changeableTiles.flatMap((tile) =>
          tile.type === "crystal" ? [tile.playerSlot] : [],
        ),
        [0, 0, 0],
      );
    } finally {
      await prisma.event.deleteMany({ where: { matchId } });
      await prisma.match.delete({ where: { id: matchId } });
    }
  },
);
