import { prisma } from "server/prisma/prisma-client";
import type { Prisma } from "@prisma/client";

export async function deleteMatches(where: Prisma.MatchWhereInput) {
  return prisma.$transaction(async (tx) => {
    const matches = await tx.match.findMany({ where, select: { id: true } });
    const ids = matches.map(({ id }) => id);
    const matchId = { in: ids };
    const events = await tx.event.deleteMany({ where: { matchId } });
    const notes = await tx.notes.deleteMany({ where: { matchId } });
    const messages = await tx.chatMessage.deleteMany({ where: { matchId } });
    const deleted = await tx.match.deleteMany({ where: { id: matchId } });

    return {
      matches: deleted.count,
      events: events.count,
      notes: notes.count,
      messages: messages.count,
    };
  });
}
