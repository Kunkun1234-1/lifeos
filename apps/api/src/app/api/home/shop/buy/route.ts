import { NextResponse } from "next/server";
import { BuyHomeItemInputSchema } from "@lifeos/contracts";
import { getHomeItemDef } from "@lifeos/domain";
import { prisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/user";

class HomeShopRuleError extends Error {}

export async function POST(req: Request) {
  const userId = await getCurrentUserId();

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体不是合法 JSON" }, { status: 400 });
  }

  const parsed = BuyHomeItemInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "购买参数无效" }, { status: 400 });
  }

  const quantity = parsed.data.quantity ?? 1;
  const def = getHomeItemDef(parsed.data.itemKey);
  if (!def) {
    return NextResponse.json({ error: "家居商品不存在" }, { status: 404 });
  }
  if (def.isCoreFurniture || def.priceGold <= 0) {
    return NextResponse.json({ error: "该物品不可通过金币商店购买" }, { status: 400 });
  }

  const totalCost = def.priceGold * quantity;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const goldDebit = await tx.currency.updateMany({
        where: { userId, gold: { gte: totalCost } },
        data: { gold: { decrement: totalCost } },
      });
      if (goldDebit.count !== 1) {
        throw new HomeShopRuleError("金币余额不足");
      }

      const ownedItem = await tx.userHomeItem.upsert({
        where: { userId_itemKey: { userId, itemKey: def.itemKey } },
        create: {
          userId,
          itemKey: def.itemKey,
          quantity,
        },
        update: {
          quantity: { increment: quantity },
        },
      });

      const [currency, placedCount] = await Promise.all([
        tx.currency.findUnique({
          where: { userId },
          select: { gold: true },
        }),
        tx.homePlacement.count({
          where: { userId, itemKey: def.itemKey },
        }),
      ]);

      return {
        item: {
          itemKey: ownedItem.itemKey,
          quantity: ownedItem.quantity,
          placedCount,
          unlockedAt: ownedItem.unlockedAt.toISOString(),
        },
        gold: currency?.gold ?? 0,
        spentGold: totalCost,
      };
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof HomeShopRuleError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}
