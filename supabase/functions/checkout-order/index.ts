import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import {
  readJson,
  requireTableSession,
} from "../_shared/request.ts";
import { enforceTableRateLimit } from "../_shared/rate-limit.ts";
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
};

Deno.serve(async (request) => {
  const optionsResponse = handleOptions(request);
  if (optionsResponse) return optionsResponse;

  try {
    const {
      giftingTo,
      items,
      specialRequests,
      tableSessionToken,
    } = await readJson<CheckoutRequest>(request);
    const session = await requireTableSession(tableSessionToken);
    if (session.error) return session.error;
    const tableUuid = session.tableUuid!;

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

    const rateLimitError = await enforceTableRateLimit({
      action: "checkout_order",
      limit: 10,
      tableUuid,
      windowSeconds: 60,
    });
    if (rateLimitError) return rateLimitError;

    const supabase = createAdminClient();

    // Validate all submitted products exist in the catalog
    const productIds = normalizedItems.map((item) => item.idProduct);
    const { data: existingProducts, error: productError } = await supabase
      .from("Product")
      .select("idProduct")
      .in("idProduct", productIds);

    if (productError) {
      return jsonResponse({ error: "Failed to validate products." }, { status: 500 });
    }

    const validProductIds = new Set((existingProducts ?? []).map((p: { idProduct: number }) => p.idProduct));
    const invalidIds = productIds.filter((id) => !validProductIds.has(id));
    if (invalidIds.length > 0) {
      return jsonResponse(
        { error: `Invalid product IDs: ${invalidIds.join(", ")}` },
        { status: 400 },
      );
    }

    const { data: table, error: tableError } = await supabase
      .from("Table")
      .select("idTable")
      .eq("uuid", tableUuid)
      .single();

    if (tableError || !table) {
      return jsonResponse({ error: "Table not found." }, { status: 404 });
    }

    const status = 0;
    const note = (specialRequests ?? "").trim().slice(0, 500);
    let orderKind: "gift" | "standard" = "standard";
    let recipientTableId: number | null = null;

    if (giftingTo) {
      const giftingTable = Number(giftingTo);

      if (!Number.isFinite(giftingTable) || giftingTable <= 0) {
        return jsonResponse({ error: "Invalid gifting target." }, { status: 400 });
      }

      // Validate target table exists
      const { data: targetTable, error: targetError } = await supabase
        .from("Table")
        .select("idTable")
        .eq("idTable", giftingTable)
        .single();

      if (targetError || !targetTable) {
        return jsonResponse({ error: "Gift target table not found." }, { status: 404 });
      }

      // Prevent self-gifting
      if (targetTable.idTable === table.idTable) {
        return jsonResponse({ error: "Cannot gift to your own table." }, { status: 400 });
      }

      orderKind = "gift";
      recipientTableId = giftingTable;
    }

    const { data: order, error: orderError } = await supabase
      .from("Orders")
      .insert([{
        idTable: table.idTable,
        orderKind,
        recipientTableId,
        specialRequests: note,
        status,
      }])
      .select("idOrder, orderKind, orderTime, recipientTableId, status, specialRequests")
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
