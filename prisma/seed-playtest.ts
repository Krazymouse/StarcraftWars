import { PrismaClient } from "@prisma/client";
import type { Position } from "shared/schemas/position";
import type { PropertyTileType, Tile } from "shared/schemas/tile";
const prisma = new PrismaClient();

function crystalCrossingTiles(): Tile[][] {
  const width = 19;
  const tiles: Tile[][] = Array.from({ length: 11 }, (_, row) =>
    Array.from({ length: width }, () =>
      row === 5 ? { type: "road", variant: "right-left" } : { type: "plain", variant: "normal" },
    ),
  );
  const bases: [Position, PropertyTileType][] = [
    [[1, 5], "hq"],
    [[2, 3], "base"],
    [[2, 7], "port"],
    [[3, 5], "lab"],
    [[4, 5], "airport"],
    [[4, 2], "city"],
  ];

  for (const [[x, y], type] of bases) {
    tiles[y][x] = { type, playerSlot: 0 };
    tiles[y][width - 1 - x] = { type, playerSlot: 1 };
  }

  for (const y of [2, 5, 8]) {
    tiles[y][9] = { type: "crystal", playerSlot: -1 };
  }

  return tiles;
}


async function main() {
  if (!(await prisma.wWMap.findFirst({ where: { name: "Crystal Crossing" } }))) {
    await prisma.wWMap.create({ data: { name: "Crystal Crossing", numberOfPlayers: 2, predeployedUnits: [], tiles: crystalCrossingTiles() } });
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
