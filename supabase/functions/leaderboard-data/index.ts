import { handleOptions, internalErrorResponse, jsonResponse } from "../_shared/cors.ts";
import {
  readJson,
  requireTableSession,
} from "../_shared/request.ts";
import { enforceTableRateLimit } from "../_shared/rate-limit.ts";
import { createAdminClient } from "../_shared/supabase.ts";

type TotalRow = {
  idTable: number | string | null;
  total: number | string | null;
};

type TableRow = {
  description: string | null;
  idTable: number;
  mood: string | null;
  party_photo: string | null;
  profile_updated_at: string | null;
  username: string | null;
};

type GiftRow = {
  giftMessage: string | null;
  giftReaction: string | null;
  giftReactionAt: string | null;
  idOrder: number;
  idTable: number;
  orderTime: string;
  recipientTableId: number | null;
};

type GiftItemRow = {
  idOrder: number;
  quantity: number | string | null;
  product: {
    productName: string | null;
  } | null;
};

type LeaderboardRequest = {
  tableSessionToken?: string;
};

type Title = "top" | "giver" | "popular";

// The table with the highest count wins; a tie goes to the better rank.
function pickLeader(
  counts: Map<number, number>,
  rankOf: (idTable: number) => number,
): number | null {
  let leader: number | null = null;
  let best = 0;
  for (const [idTable, count] of counts) {
    if (
      count > best ||
      (count === best && leader !== null && rankOf(idTable) < rankOf(leader))
    ) {
      leader = idTable;
      best = count;
    }
  }
  return best > 0 ? leader : null;
}

Deno.serve(async (request) => {
  const optionsResponse = handleOptions(request);
  if (optionsResponse) return optionsResponse;

  try {
    const { tableSessionToken } = await readJson<LeaderboardRequest>(request);
    const session = await requireTableSession(tableSessionToken);
    if (session.error) return session.error;
    const tableUuid = session.tableUuid!;
    const rateLimitError = await enforceTableRateLimit({
      action: "leaderboard_data",
      limit: 30,
      tableUuid,
      windowSeconds: 60,
    });
    if (rateLimitError) return rateLimitError;

    const supabase = createAdminClient();
    const { data: currentTable, error: currentTableError } = await supabase
      .from("Table")
      .select("idTable")
      .eq("uuid", tableUuid)
      .single();

    if (currentTableError || !currentTable) {
      return jsonResponse({ error: "Table not found." }, { status: 404 });
    }
    const ownTableId = Number(currentTable.idTable);

    const sessionVersion = session.payload!.sessionVersion;
    const [
      { data: totals, error: totalsError },
      { data: tableDetails, error: tableError },
      { data: gifts, error: giftsError },
    ] = await Promise.all([
      supabase.rpc("guest_leaderboard_totals", { p_session_version: sessionVersion }),
      supabase
        .from("Table")
        .select("idTable, username, description, party_photo, mood, profile_updated_at"),
      supabase
        .from("Orders")
        .select(
          "idOrder, idTable, recipientTableId, giftMessage, giftReaction, giftReactionAt, orderTime",
        )
        .eq("orderKind", "gift")
        .eq("session_version", sessionVersion)
        .order("orderTime", { ascending: false })
        .limit(1000),
    ]);

    if (totalsError || tableError || giftsError) {
      return internalErrorResponse();
    }

    const giftRows = (gifts ?? []) as GiftRow[];
    const received = giftRows
      .filter((gift) => Number(gift.recipientTableId) === ownTableId && gift.giftMessage)
      .slice(0, 50);
    const sent = giftRows
      .filter((gift) => Number(gift.idTable) === ownTableId)
      .slice(0, 50);

    const itemOrderIds = [...received, ...sent].map((gift) => gift.idOrder);
    let giftItems: GiftItemRow[] = [];
    if (itemOrderIds.length) {
      const { data, error } = await supabase
        .from("Item")
        .select("idOrder, quantity, product:Product!idProduct (productName)")
        .in("idOrder", itemOrderIds);
      if (error) return internalErrorResponse();
      giftItems = (data ?? []) as unknown as GiftItemRow[];
    }

    const itemsByOrderId = giftItems.reduce(
      (acc: Record<number, GiftItemRow[]>, item) => {
        const orderId = Number(item.idOrder);
        if (!acc[orderId]) acc[orderId] = [];
        acc[orderId].push(item);
        return acc;
      },
      {},
    );
    const itemsOf = (idOrder: number) =>
      (itemsByOrderId[Number(idOrder)] ?? []).map((item) => ({
        quantity: Number(item.quantity ?? 0),
        product: item.product ? { productName: item.product.productName ?? null } : null,
      }));

    const tables = (tableDetails ?? []) as TableRow[];
    const tablesById = new Map(tables.map((table) => [Number(table.idTable), table]));
    const tableRef = (idTable: number | null) => {
      if (idTable == null) return null;
      const table = tablesById.get(Number(idTable));
      return table ? { idTable: Number(idTable), username: table.username ?? null } : null;
    };

    const spendingMap = new Map(
      ((totals ?? []) as TotalRow[]).map((row) => [Number(row.idTable), Number(row.total ?? 0)]),
    );

    const giftsSent = new Map<number, number>();
    const giftsReceived = new Map<number, number>();
    for (const gift of giftRows) {
      const from = Number(gift.idTable);
      giftsSent.set(from, (giftsSent.get(from) ?? 0) + 1);
      if (gift.recipientTableId != null) {
        const to = Number(gift.recipientTableId);
        giftsReceived.set(to, (giftsReceived.get(to) ?? 0) + 1);
      }
    }

    // Only tables that spent something get a rank; amounts never leave here.
    const ranked = tables
      .map((table) => ({ idTable: Number(table.idTable), spent: spendingMap.get(Number(table.idTable)) ?? 0 }))
      .filter((entry) => entry.spent > 0)
      .sort((left, right) => right.spent - left.spent || left.idTable - right.idTable);
    const rankById = new Map(ranked.map((entry, index) => [entry.idTable, index + 1]));
    const rankOf = (idTable: number) => rankById.get(idTable) ?? Number.POSITIVE_INFINITY;

    const titlesById = new Map<number, Title[]>();
    const award = (idTable: number | null, title: Title) => {
      if (idTable == null) return;
      titlesById.set(idTable, [...(titlesById.get(idTable) ?? []), title]);
    };
    award(ranked[0]?.idTable ?? null, "top");
    award(pickLeader(giftsSent, rankOf), "giver");
    award(pickLeader(giftsReceived, rankOf), "popular");

    const leaderboard = tables
      .map((table) => {
        const idTable = Number(table.idTable);
        const hasProfile = Boolean(
          table.username || table.description || table.party_photo || table.mood,
        );
        return {
          idTable,
          username: table.username,
          description: table.description,
          party_photo: table.party_photo,
          mood: table.mood,
          updatedAt: table.profile_updated_at,
          rank: rankById.get(idTable) ?? null,
          titles: titlesById.get(idTable) ?? [],
          active: hasProfile ||
            rankById.has(idTable) ||
            giftsSent.has(idTable) ||
            giftsReceived.has(idTable),
          ...(idTable === ownTableId ? { total_spent: spendingMap.get(idTable) ?? 0 } : {}),
        };
      })
      .sort((left, right) => rankOf(left.idTable) - rankOf(right.idTable) || left.idTable - right.idTable);

    const messages = received.map((gift) => ({
      idOrder: gift.idOrder,
      orderKind: "gift",
      orderTime: gift.orderTime,
      specialRequests: gift.giftMessage ?? "",
      reaction: gift.giftReaction ?? null,
      senderTable: tableRef(gift.idTable),
      orderItems: itemsOf(gift.idOrder),
    }));

    const sentGifts = sent.map((gift) => ({
      idOrder: gift.idOrder,
      orderTime: gift.orderTime,
      message: gift.giftMessage ?? "",
      reaction: gift.giftReaction ?? null,
      reactionAt: gift.giftReactionAt ?? null,
      recipientTable: tableRef(gift.recipientTableId),
      orderItems: itemsOf(gift.idOrder),
    }));

    return jsonResponse({ leaderboard, messages, sentGifts });
  } catch (error) {
    return internalErrorResponse(error);
  }
});
