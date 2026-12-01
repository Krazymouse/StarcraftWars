import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { deleteMatches } from "server/match-cleanup";
import { MatchStore } from "server/match-store";
import { prisma } from "server/prisma/prisma-client";
import { appRouter } from "server/routers/app";
import { starcraftRuleset } from "shared/schemas/game-version";
import type { MatchRules } from "shared/schemas/match-rules";
import type { Emittable } from "shared/types/events";

void test(
  "match membership, surrender, cleanup and reconstruction",
  {
    skip: process.env.STARCRAFT_TEST_DATABASE !== "1",
  },
  async () => {
    const stamp = randomUUID();
    const owners = await Promise.all(
      [0, 1].map((index) =>
        prisma.user.create({
          data: {
            name: stamp + index,
            identities: { create: { name: stamp + index, displayName: String(index) } },
          },
          include: { identities: true },
        }),
      ),
    );
    const actors = owners.map((user) => ({
      playerId: user.identities[0].id,
      api: appRouter.createCaller({
        session: { user: { ...{ id: user.id }, name: user.name }, expires: "2099-01-01" },
        req: undefined,
        res: undefined,
      }),
    }));
    const [host, guest] = actors;
    const map = await prisma.wWMap.create({
      data: {
        name: stamp,
        numberOfPlayers: 2,
        predeployedUnits: [],
        tiles: [
          [
            { type: "base", playerSlot: 0 },
            { type: "plain", variant: "normal" },
            { type: "base", playerSlot: 1 },
          ],
        ],
      },
    });
    const rules: MatchRules = {
      ruleset: starcraftRuleset,
      startingFunds: 100,
      fundsPerProperty: 50,
      unitCapPerPlayer: 10,
      fogOfWar: false,
      bannedUnitTypes: [],
      labUnitTypes: [],
      captureLimit: 50,
      dayLimit: 50,
      weatherSetting: "clear",
      teamMapping: [0, 1],
    };
    const create = () => host.api.match.create({ playerId: host.playerId, mapId: map.id, rules });
    const ids: string[] = [];

    try {
      const { id: canceled } = await create();
      ids.push(canceled);
      const room = { matchId: canceled, playerId: host.playerId };
      const visitor = { matchId: canceled, playerId: guest.playerId };
      await guest.api.match.join({
        ...visitor,
        playerSlot: 1,
        selectedCO: { name: "artanis", version: starcraftRuleset },
      });
      await assert.rejects(guest.api.match.cancel(visitor), /Only the host/);
      await guest.api.match.leave(visitor);
      await guest.api.match.join({
        ...visitor,
        playerSlot: 1,
        selectedCO: { name: "artanis", version: starcraftRuleset },
      });
      await host.api.match.leave(room);
      await guest.api.match.cancel(visitor);
      assert.equal(await prisma.match.count({ where: { id: canceled } }), 0);

      const { id: matchId } = await create();
      ids.push(matchId);
      const raynor = { matchId, playerId: host.playerId };
      const artanis = { matchId, playerId: guest.playerId };
      await guest.api.match.join({
        ...artanis,
        playerSlot: 1,
        selectedCO: { name: "artanis", version: starcraftRuleset },
      });
      await host.api.match.setReady({ ...raynor, readyState: true });
      await guest.api.match.setReady({ ...artanis, readyState: true });
      await host.api.action.send({
        ...raynor,
        type: "build",
        unitType: "marine",
        position: [0, 0],
      });
      const active = new MatchStore();
      await active.rebuild();
      assert.equal(active.get(matchId)?.getUnit([0, 0])?.data.type, "marine");
      assert.equal(active.get(matchId)?.status, "playing");

      const updates: Emittable[] = [];
      const subscriptions = [
        (await host.api.action.onEvent(raynor)).subscribe({ next: (event) => updates.push(event) }),
        (await guest.api.action.onEvent(artanis)).subscribe({
          next: (event) => updates.push(event),
        }),
      ];

      try {
        await guest.api.match.surrender(artanis);
        assert.deepEqual(
          updates.map(({ type }) => type),
          ["match-updated", "match-updated"],
        );
      } finally {
        subscriptions.forEach((subscription) => subscription.unsubscribe());
      }

      const done = await guest.api.match.full(artanis);
      assert.equal(done.status, "finished");
      assert.deepEqual(done.result, { reason: "surrender", winningTeamPlayerIds: [host.playerId] });
      assert.equal(done.players[1].status, "surrendered");
      await assert.rejects(
        host.api.action.send({ ...raynor, type: "passTurn" }),
        /match must be playing/,
      );
      await assert.rejects(guest.api.match.surrender(artanis), /active player/);
      assert.equal(
        await prisma.event.count({
          where: { matchId, content: { path: ["type"], equals: "surrender" } },
        }),
        1,
      );

      const broken = await create();
      ids.push(broken.id);
      await prisma.event.create({
        data: {
          matchId: broken.id,
          content: {
            type: "move",
            path: [[16, 3]],
            trap: false,
            subEvent: { type: "attack", defenderHP: 0, defenderPosition: [0, 0] },
          },
        },
      });
      const restarted = new MatchStore();
      await restarted.rebuild();
      assert.equal(restarted.get(broken.id), undefined);
      assert.equal(restarted.get(matchId)?.status, "finished");
      assert.deepEqual(restarted.get(matchId)?.result, done.result);
      assert.equal(restarted.get(matchId)?.getUnit([0, 0])?.data.type, "marine");
      assert.equal(await prisma.match.count({ where: { id: broken.id } }), 1);
      assert.equal((await deleteMatches({ id: broken.id })).events, 1);
      assert.equal(await prisma.match.count({ where: { id: matchId } }), 1);
      assert.equal(
        await prisma.user.count({ where: { id: { in: owners.map(({ id }) => id) } } }),
        2,
      );
      assert.equal(
        await prisma.player.count({ where: { userId: { in: owners.map(({ id }) => id) } } }),
        2,
      );
      assert.equal(await prisma.wWMap.count({ where: { id: map.id } }), 1);
    } finally {
      await deleteMatches({ id: { in: ids } });
      await prisma.wWMap.delete({ where: { id: map.id } });
      await prisma.player.deleteMany({
        where: { id: { in: actors.map(({ playerId }) => playerId) } },
      });
      await prisma.user.deleteMany({ where: { id: { in: owners.map(({ id }) => id) } } });
      await prisma.$disconnect();
    }
  },
);
