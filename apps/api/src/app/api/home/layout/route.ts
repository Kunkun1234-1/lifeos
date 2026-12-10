import { NextResponse } from "next/server";
import {
  SaveHomeLayoutInputSchema,
  type HomePlacementDTO,
  type HomeRotation,
  type HomeSnapshotDTO,
  type HomeSurfaceType,
} from "@lifeos/contracts";
import {
  createDefaultHomeStarterInventory,
  validateFullHomeLayout,
} from "@lifeos/domain";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/user";

class HomeLayoutRuleError extends Error {}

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

export async function PUT(req: Request) {
  const userId = await getCurrentUserId();

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体不是合法 JSON" }, { status: 400 });
  }

  const parsed = SaveHomeLayoutInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "布局参数格式无效" }, { status: 400 });
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      let dbItems = await tx.userHomeItem.findMany({
        where: { userId },
        orderBy: [{ unlockedAt: "asc" }, { itemKey: "asc" }],
      });

      const ownedKeySet = new Set(dbItems.map((item) => item.itemKey));
      const starterInventory = createDefaultHomeStarterInventory();
      const missingStarters = starterInventory.filter(
        (item) => !ownedKeySet.has(item.itemKey),
      );

      if (missingStarters.length > 0) {
        for (const item of missingStarters) {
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
        dbItems = await tx.userHomeItem.findMany({
          where: { userId },
          orderBy: [{ unlockedAt: "asc" }, { itemKey: "asc" }],
        });
      }

      const ownedQuantitiesMap = new Map<string, number>();
      for (const item of dbItems) {
        ownedQuantitiesMap.set(item.itemKey, item.quantity);
      }

      const validation = validateFullHomeLayout(
        parsed.data.placements,
        ownedQuantitiesMap,
      );
      if (!validation.valid) {
        throw new HomeLayoutRuleError(validation.error ?? "家居布局校验失败");
      }

      await tx.homePlacement.deleteMany({ where: { userId } });

      if (parsed.data.placements.length > 0) {
        await tx.homePlacement.createMany({
          data: parsed.data.placements.map((placement) => ({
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
        });
      }

      const [savedPlacements, currency] = await Promise.all([
        tx.homePlacement.findMany({
          where: { userId },
          orderBy: [{ isCoreFurniture: "desc" }, { createdAt: "asc" }, { instanceId: "asc" }],
        }),
        tx.currency.findUnique({
          where: { userId },
          select: { gold: true },
        }),
      ]);

      return { dbItems, savedPlacements, currency };
    });

    const placements = result.savedPlacements.map(serializePlacement);
    const placedCountByKey = new Map<string, number>();
    for (const placement of placements) {
      placedCountByKey.set(
        placement.itemKey,
        (placedCountByKey.get(placement.itemKey) ?? 0) + 1,
      );
    }

    const snapshot: HomeSnapshotDTO = {
      items: result.dbItems.map((row) => ({
        itemKey: row.itemKey,
        quantity: row.quantity,
        placedCount: placedCountByKey.get(row.itemKey) ?? 0,
        unlockedAt: row.unlockedAt.toISOString(),
      })),
      placements,
      gold: result.currency?.gold ?? 0,
    };

    return NextResponse.json(snapshot);
  } catch (error) {
    if (error instanceof HomeLayoutRuleError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}
