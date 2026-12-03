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
  party_photo: string | null;
  username: string | null;
};

type GiftMessageRow = {
  idOrder: number;
  idTable: number;
  orderKind?: string | null;
  orderTime: string;
  giftMessage?: string | null;
  status: number;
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

    const sessionVersion = session.payload!.sessionVersion;
    const [
      { data: totals, error: totalsError },
      { data: tableDetails, error: tableError },
      { data: messages, error: messagesError },
    ] = await Promise.all([
      supabase.rpc("guest_leaderboard_totals", { p_session_version: sessionVersion }),
      supabase
        .from("Table")
        .select("idTable, username, description, party_photo"),
      supabase
        .from("Orders")
        .select("idOrder, idTable, orderKind, giftMessage, orderTime, status")
        .eq("orderKind", "gift")
        .eq("recipientTableId", currentTable.idTable)
        .eq("session_version", sessionVersion)
        .order("orderTime", { ascending: false })
        .limit(50),
    ]);

    if (totalsError || tableError || messagesError) {
      return internalErrorResponse();
    }

    const messageOrderIds = ((messages ?? []) as GiftMessageRow[]).map((message) =>
      message.idOrder
    );
    let messageItems: GiftItemRow[] = [];
    if (messageOrderIds.length) {
      const { data, error } = await supabase
        .from("Item")
        .select("idOrder, quantity, product:Product!idProduct (productName)")
        .in("idOrder", messageOrderIds);
      if (error) return internalErrorResponse();
      messageItems = (data ?? []) as unknown as GiftItemRow[];
    }

    const tablesById = new Map(
      ((tableDetails ?? []) as TableRow[]).map((table) => [
        Number(table.idTable),
        table,
      ]),
    );

    const itemsByOrderId = messageItems.reduce(
      (acc: Record<number, GiftItemRow[]>, item) => {
        const orderId = Number(item.idOrder);
        if (!acc[orderId]) acc[orderId] = [];
        acc[orderId].push(item);
        return acc;
      },
      {},
    );

    const spendingMap = ((totals ?? []) as TotalRow[]).reduce(
      (acc: Record<number, number>, row) => {
        acc[Number(row.idTable)] = Number(row.total ?? 0);
        return acc;
      },
      {},
    );

    const leaderboard = ((tableDetails ?? []) as TableRow[])
      .map((table) => ({
        description: table.description,
        idTable: table.idTable,
        party_photo: table.party_photo,
        username: table.username,
        totalSpentForRanking: spendingMap[Number(table.idTable)] ?? 0,
      }))
      .sort((left, right) => right.totalSpentForRanking - left.totalSpentForRanking)
      .map(({ totalSpentForRanking, ...entry }, index) => ({
        ...entry,
        rank: index + 1,
        ...(Number(entry.idTable) === Number(currentTable.idTable)
          ? { total_spent: totalSpentForRanking }
          : {}),
      }));

    const filteredMessages = ((messages ?? []) as GiftMessageRow[])
      .filter((message) => message.giftMessage)
      .map((message) => ({
        idOrder: message.idOrder,
        orderKind: message.orderKind ?? null,
        orderTime: message.orderTime,
        specialRequests: message.giftMessage ?? "",
        senderTable: tablesById.get(Number(message.idTable))
          ? {
            idTable: Number(message.idTable),
            username: tablesById.get(Number(message.idTable))?.username ?? null,
          }
          : null,
        orderItems: (itemsByOrderId[Number(message.idOrder)] ?? []).map((item) => ({
          quantity: Number(item.quantity ?? 0),
          product: item.product
            ? { productName: item.product.productName ?? null }
            : null,
        })),
      }));

    return jsonResponse({
      leaderboard,
      messages: filteredMessages,
    });
  } catch (error) {
    return internalErrorResponse(error);
  }
});
