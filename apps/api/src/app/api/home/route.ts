import { NextResponse } from "next/server";
import type {
  HomePlacementDTO,
  HomeRotation,
  HomeSnapshotDTO,
  HomeSurfaceType,
} from "@lifeos/contracts";
import {
  createDefaultHomeLayout,
  createDefaultHomeStarterInventory,
} from "@lifeos/domain";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/user";

function toSurfaceType(value: string): HomeSurfaceType {
  if (value === "surface" || value === "wall") return value;
  return "floor";
}

function toRotation(value: number): HomeRotation {
  if (value === 90 || value === 180 || value === 270) return value;
  return 0;
}

function serializePlacement(row: {
  instanceId: string;
  itemKey: string;
  isCoreFurniture: boolean;
  surfaceType: string;
  parentInstanceId: string | null;
  gridX: number;
  gridY: number;
  gridZ: number;
  rotation: number;
}): HomePlacementDTO {
  return {
    instanceId: row.instanceId,
    itemKey: row.itemKey,
    isCoreFurniture: row.isCoreFurniture,
    surfaceType: toSurfaceType(row.surfaceType),
    parentInstanceId: row.parentInstanceId,
    gridX: row.gridX,
    gridY: row.gridY,
    gridZ: row.gridZ,
    rotation: toRotation(row.rotation),
  };
}

export async function GET() {
  const userId = await getCurrentUserId();

  let [dbItems, dbPlacements, currency] = await Promise.all([
    prisma.userHomeItem.findMany({
      where: { userId },
      orderBy: [{ unlockedAt: "asc" }, { itemKey: "asc" }],
    }),
    prisma.homePlacement.findMany({
      where: { userId },
      orderBy: [{ isCoreFurniture: "desc" }, { createdAt: "asc" }, { instanceId: "asc" }],
    }),
    prisma.currency.findUnique({
      where: { userId },
      select: { gold: true },
    }),
  ]);

  if (dbPlacements.length === 0) {
    const starterInventory = createDefaultHomeStarterInventory();
    const defaultLayout = createDefaultHomeLayout();

    const seeded = await prisma.$transaction(async (tx) => {
      const existingPlacements = await tx.homePlacement.findMany({
        where: { userId },
        orderBy: [{ isCoreFurniture: "desc" }, { createdAt: "asc" }, { instanceId: "asc" }],
      });

      if (existingPlacements.length === 0) {
        for (const item of starterInventory) {
          await tx.userHomeItem.upsert({
            where: { userId_itemKey: { userId, itemKey: item.itemKey } },
            create: {
              userId,
              itemKey: item.itemKey,
              quantity: item.quantity,
            },
            update: {},
          });
        }

        await tx.homePlacement.createMany({
          data: defaultLayout.map((placement) => ({
            userId,
            instanceId: placement.instanceId,
            itemKey: placement.itemKey,
            isCoreFurniture: placement.isCoreFurniture,
            surfaceType: placement.surfaceType,
            parentInstanceId: placement.parentInstanceId,
            gridX: placement.gridX,
            gridY: placement.gridY,
            gridZ: placement.gridZ,
            rotation: placement.rotation,
          })),
          skipDuplicates: true,
        });
      }

      return Promise.all([
        tx.userHomeItem.findMany({
          where: { userId },
          orderBy: [{ unlockedAt: "asc" }, { itemKey: "asc" }],
        }),
        tx.homePlacement.findMany({
          where: { userId },
          orderBy: [{ isCoreFurniture: "desc" }, { createdAt: "asc" }, { instanceId: "asc" }],
        }),
        tx.currency.findUnique({
          where: { userId },
          select: { gold: true },
        }),
      ]);
    });

    [dbItems, dbPlacements, currency] = seeded;
  }

  const placements = dbPlacements.map(serializePlacement);
  const placedCountByKey = new Map<string, number>();
  for (const placement of placements) {
    placedCountByKey.set(
      placement.itemKey,
      (placedCountByKey.get(placement.itemKey) ?? 0) + 1,
    );
  }

  const snapshot: HomeSnapshotDTO = {
    items: dbItems.map((row) => ({
      itemKey: row.itemKey,
      quantity: row.quantity,
      placedCount: placedCountByKey.get(row.itemKey) ?? 0,
      unlockedAt: row.unlockedAt.toISOString(),
    })),
    placements,
    gold: currency?.gold ?? 0,
  };

  return NextResponse.json(snapshot);
}
