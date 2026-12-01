import { prisma } from "server/prisma/prisma-client";
import { deleteMatches } from "server/match-cleanup";
import type { Prisma } from "@prisma/client";

async function main() {
  const [command, selector, value, apply, ...extra] = process.argv.slice(2);

  if (extra.length > 0 || (apply !== undefined && apply !== "--apply") || !value) {
    throw new Error(
      "Usage: matches:alpha purge (--before UTC_TIMESTAMP | --match ID) [--apply], or terminate --match ID [--apply]",
    );
  }

  if (command === "terminate" && selector === "--match") {
    const match = await prisma.match.findFirstOrThrow({
      where: { id: value, status: "playing" },
      select: { id: true },
    });

    if (apply === "--apply") {
      await prisma.$transaction([
        prisma.match.update({
          where: { id: match.id, status: "playing" },
          data: { status: "finished" },
        }),
        prisma.event.create({
          data: {
            matchId: match.id,
            content: { type: "matchEnd", reason: "administrative", winningTeamPlayerIds: null },
          },
        }),
      ]);
    }

    console.log(JSON.stringify({ match: match.id, terminated: apply === "--apply" }));
    return;
  }

  let where: Prisma.MatchWhereInput;

  if (command === "purge" && selector === "--match") {
    where = { id: value };
  } else if (
    command === "purge" &&
    selector === "--before" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value)
  ) {
    const cutoff = new Date(value);

    if (!Number.isFinite(cutoff.getTime()) || cutoff.getTime() > Date.now()) {
      throw new Error("Provide a valid cutoff in the past");
    }

    where = { createdAt: { lt: cutoff } };
  } else {
    throw new Error(
      "Specify purge --before UTC_TIMESTAMP, purge --match ID, or terminate --match ID",
    );
  }

  if (apply === "--apply") {
    console.log(JSON.stringify({ applied: true, ...(await deleteMatches(where)) }));
  } else {
    const matches = await prisma.match.count({ where });
    const events = await prisma.event.count({ where: { match: where } });
    console.log(JSON.stringify({ applied: false, matches, events }));
  }
}

void (async () => {
  try {
    await main();
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
})();
