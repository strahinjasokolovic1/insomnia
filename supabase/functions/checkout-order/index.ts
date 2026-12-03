import { handleOptions, internalErrorResponse, jsonResponse } from "../_shared/cors.ts";
import {
  isUuid,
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
  clientRequestId?: string;
  giftMessage?: string;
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
      giftMessage,
      items,
      clientRequestId,
      specialRequests,
      tableSessionToken,
    } = await readJson<CheckoutRequest>(request);
    const session = await requireTableSession(tableSessionToken);
    if (session.error) return session.error;
    const tableUuid = session.tableUuid!;

    if (!Array.isArray(items) || !items.length) {
      return jsonResponse({ error: "Cart is empty.", code: "empty_cart" }, { status: 400 });
    }
    if (items.length > 50) {
      return jsonResponse({ error: "Too many different products." }, { status: 400 });
    }

    const normalizedItems = items.map((item) => ({
      idProduct: Number(item?.idProduct),
      quantity: Number(item?.quantity),
    }));

    if (
      normalizedItems.some((item) =>
        !Number.isSafeInteger(item.idProduct) ||
        item.idProduct <= 0 ||
        !Number.isSafeInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 20
      )
    ) {
      return jsonResponse({ error: "No valid order items." }, { status: 400 });
    }
    if (new Set(normalizedItems.map((item) => item.idProduct)).size !== normalizedItems.length) {
      return jsonResponse({ error: "Duplicate products are not allowed." }, { status: 400 });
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
      .select("idProduct, available")
      .in("idProduct", productIds);

    if (productError) {
      return jsonResponse({ error: "Failed to validate products." }, { status: 500 });
    }

    const availableProductIds = new Set(
      (existingProducts ?? [])
        .filter((product: { available?: boolean }) => product.available === true)
        .map((product: { idProduct: number }) => product.idProduct),
    );
    const unavailableIds = productIds.filter((id) => !availableProductIds.has(id));
    if (unavailableIds.length > 0) {
      return jsonResponse(
        {
          error: "Some products are no longer available.",
          code: "products_unavailable",
          unavailableIds,
        },
        { status: 409 },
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

    if (specialRequests !== undefined && typeof specialRequests !== "string") {
      return jsonResponse({ error: "Invalid special request." }, { status: 400 });
    }
    if (giftMessage !== undefined && typeof giftMessage !== "string") {
      return jsonResponse({ error: "Invalid gift message." }, { status: 400 });
    }
    if (clientRequestId !== undefined && clientRequestId !== null && !isUuid(clientRequestId)) {
      return jsonResponse({ error: "Invalid request identifier." }, { status: 400 });
    }
    const note = (specialRequests ?? "").trim().slice(0, 500);
    let recipientTableId: number | null = null;

    if (giftingTo) {
      const giftingTable = Number(giftingTo);

      if (!Number.isSafeInteger(giftingTable) || giftingTable <= 0) {
        return jsonResponse({ error: "Invalid gifting target." }, { status: 400 });
      }
      if (!giftMessage?.trim()) {
        return jsonResponse(
          { error: "Gift message is required.", code: "gift_message_required" },
          { status: 400 },
        );
      }
      if (giftMessage.trim().length > 500) {
        return jsonResponse({ error: "Gift message is too long." }, { status: 400 });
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

      recipientTableId = giftingTable;
    }

    const { data: order, error: orderError } = await supabase.rpc("create_guest_order", {
      p_table_uuid: tableUuid,
      p_items: normalizedItems,
      p_special_requests: note,
      p_gifting_to: recipientTableId,
      p_client_request_id: clientRequestId ?? null,
      p_gift_message: giftMessage?.trim() || null,
    });

    if (orderError || !order) {
      return checkoutErrorResponse(orderError?.message ?? "");
    }

    return jsonResponse({ order });
  } catch (error) {
    return internalErrorResponse(error);
  }
});

function checkoutErrorResponse(message: string) {
  if (message.includes("Club session is not active")) {
    return jsonResponse(
      { error: "Ordering is closed right now.", code: "session_inactive" },
      { status: 423 },
    );
  }
  if (message.includes("Product unavailable")) {
    return jsonResponse(
      { error: "Some products are no longer available.", code: "products_unavailable" },
      { status: 409 },
    );
  }
  if (message.includes("Gift message")) {
    return jsonResponse(
      { error: "Gift message is required.", code: "gift_message_required" },
      { status: 400 },
    );
  }
  if (message.includes("gifting target")) {
    return jsonResponse({ error: "Invalid gifting target." }, { status: 400 });
  }
  if (message.includes("Table not found")) {
    return jsonResponse({ error: "Table not found." }, { status: 404 });
  }
  if (message.includes("Invalid")) {
    return jsonResponse({ error: "Invalid order." }, { status: 400 });
  }

  return internalErrorResponse();
}
