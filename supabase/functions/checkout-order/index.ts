import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import {
  readJson,
  requireTableSession,
} from "../_shared/request.ts";
import { createAdminClient } from "../_shared/supabase.ts";

type CheckoutItem = {
  idProduct: number;
  quantity: number;
};

type CheckoutRequest = {
  giftingTo?: string | null;
  items?: CheckoutItem[];
  specialRequests?: string;
  tableSessionToken?: string;
  tableUuid?: string;
};

Deno.serve(async (request) => {
  const optionsResponse = handleOptions(request);
  if (optionsResponse) return optionsResponse;

  try {
    const {
      giftingTo,
      items,
      specialRequests,
      tableUuid,
      tableSessionToken,
    } = await readJson<CheckoutRequest>(request);
    const session = await requireTableSession(tableUuid ?? "", tableSessionToken);
    if (session.error) return session.error;

    if (!items?.length) {
      return jsonResponse({ error: "Cart is empty." }, { status: 400 });
    }

    const normalizedItems = items
      .map((item) => ({
        idProduct: Number(item.idProduct),
        quantity: Number(item.quantity),
      }))
      .filter((item) => Number.isFinite(item.idProduct) && item.quantity > 0);

    if (!normalizedItems.length) {
      return jsonResponse({ error: "No valid order items." }, { status: 400 });
    }

    const supabase = createAdminClient();
    const { data: table, error: tableError } = await supabase
      .from("Table")
      .select("idTable")
      .eq("uuid", tableUuid)
      .single();

    if (tableError || !table) {
      return jsonResponse({ error: "Table not found." }, { status: 404 });
    }

    let status = 0;
    let note = (specialRequests ?? "").trim().slice(0, 500);

    if (giftingTo) {
      const giftingTable = Number(giftingTo);

      if (!Number.isFinite(giftingTable)) {
        return jsonResponse({ error: "Invalid gifting target." }, { status: 400 });
      }

      status = 1000 + giftingTable;
      note = `POKLON ZA STO ${giftingTable}${note ? ` | Poruka: ${note}` : ""}`;
    }

    const { data: order, error: orderError } = await supabase
      .from("Orders")
      .insert([{
        idTable: table.idTable,
        specialRequests: note,
        status,
      }])
      .select("idOrder, orderTime, status, specialRequests")
      .single();

    if (orderError || !order) {
      return jsonResponse(
        { error: orderError?.message ?? "Failed to create order." },
        { status: 500 },
      );
    }

    const itemsToInsert = normalizedItems.map((item) => ({
      idOrder: order.idOrder,
      idProduct: item.idProduct,
      quantity: item.quantity,
    }));

    const { error: itemsError } = await supabase.from("Item").insert(itemsToInsert);

    if (itemsError) {
      return jsonResponse({ error: itemsError.message }, { status: 500 });
    }

    return jsonResponse({ order });
  } catch (error) {
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Unexpected error." },
      { status: 500 },
    );
  }
});
