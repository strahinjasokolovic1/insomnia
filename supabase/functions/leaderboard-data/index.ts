import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import {
  readJson,
  requireTableSession,
} from "../_shared/request.ts";
import { createAdminClient } from "../_shared/supabase.ts";

type OrderItemRow = {
  Product?: {
    price?: number;
  } | null;
  quantity?: number;
};

type OrderRow = {
  Item?: OrderItemRow[] | null;
  idTable: number;
};

type TableRow = {
  description: string | null;
  idTable: number;
  party_photo: string | null;
  username: string | null;
};

type GiftMessageRow = {
  orderKind?: string | null;
  recipientTableId?: number | null;
  specialRequests?: string | null;
  status: number;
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

    const supabase = createAdminClient();
    const { data: currentTable, error: currentTableError } = await supabase
      .from("Table")
      .select("idTable")
      .eq("uuid", tableUuid)
      .single();

    if (currentTableError || !currentTable) {
      return jsonResponse({ error: "Table not found." }, { status: 404 });
    }

    const [{ data: orders, error: ordersError }, {
      data: tableDetails,
      error: tableError,
    }, {
      data: messages,
      error: messagesError,
    }] = await Promise.all([
      supabase
        .from("Orders")
        .select("idTable, Item (quantity, Product (price))"),
      supabase
        .from("Table")
        .select("idTable, username, description, party_photo"),
      supabase
        .from("Orders")
        .select(
          "idOrder, orderKind, recipientTableId, specialRequests, orderTime, status, senderTable:Table!idTable (idTable, username), orderItems:Item!idOrder (quantity, product:Product!idProduct (productName))",
        )
        .order("orderTime", { ascending: false }),
    ]);

    if (ordersError || tableError || messagesError) {
      return jsonResponse(
        {
          error: ordersError?.message ?? tableError?.message ??
            messagesError?.message ?? "Unable to load leaderboard.",
        },
        { status: 500 },
      );
    }

    const spendingMap = ((orders ?? []) as OrderRow[]).reduce((acc: Record<number, number>, order) => {
      const orderTotal = (order.Item ?? []).reduce((sum: number, item) => {
        return sum + (Number(item.Product?.price ?? 0) * Number(item.quantity ?? 0));
      }, 0);
      acc[Number(order.idTable)] = (acc[Number(order.idTable)] ?? 0) + orderTotal;
      return acc;
    }, {});

    const leaderboard = ((tableDetails ?? []) as TableRow[])
      .map((table) => ({
        description: table.description,
        idTable: table.idTable,
        party_photo: table.party_photo,
        total_spent: spendingMap[Number(table.idTable)] ?? 0,
        username: table.username,
      }))
      .sort((left, right) => right.total_spent - left.total_spent)
      .map((entry, index) => ({ ...entry, rank: index + 1 }));

    const filteredMessages = ((messages ?? []) as GiftMessageRow[]).filter((message) =>
      message.recipientTableId === Number(currentTable.idTable) ||
      (message.status > 1000 && (message.status % 1000) === Number(currentTable.idTable))
    );

    return jsonResponse({
      leaderboard,
      messages: filteredMessages,
    });
  } catch (error) {
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Unexpected error." },
      { status: 500 },
    );
  }
});
