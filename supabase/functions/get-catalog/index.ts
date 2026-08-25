import { handleOptions, internalErrorResponse, jsonResponse } from "../_shared/cors.ts";
import { readJson, requireTableSession } from "../_shared/request.ts";
import { enforceSourceRateLimit } from "../_shared/rate-limit.ts";
import { getSourceKey } from "../_shared/source-key.ts";
import { createAdminClient } from "../_shared/supabase.ts";

type ProductHistoryRow = {
  idProduct: number | string;
  month: number;
  numOfOrders: number | string;
  year: number;
};

type ProductRow = {
  ProductCategory?: {
    categoryName?: string | null;
  } | null;
  idProduct?: number | string;
  price?: number | string | null;
  productName?: string | null;
  slika?: string | null;
};

type OrderItemAggregateRow = {
  idProduct: number | string | null;
  quantity: number | string | null;
};

type CatalogRequest = {
  tableSessionToken?: string;
};

Deno.serve(async (request) => {
  const optionsResponse = handleOptions(request);
  if (optionsResponse) return optionsResponse;

  try {
    const { tableSessionToken } = await readJson<CatalogRequest>(request);
    const session = await requireTableSession(tableSessionToken);
    if (session.error) return session.error;

    const sourceKey = await getSourceKey(request);
    const rateLimitError = await enforceSourceRateLimit({
      action: "get_catalog",
      limit: 90,
      sourceKey,
      windowSeconds: 60,
    });
    if (rateLimitError) return rateLimitError;

    const supabase = createAdminClient();
    const { data: products, error: productsError } = await supabase
      .from("Product")
      .select("idProduct, productName, price, slika, ProductCategory:idProductCategoryFK (categoryName)")
      .eq("available", true);

    if (productsError) {
      return internalErrorResponse();
    }

    const now = new Date();
    const currentDay = now.getUTCDate();
    const currentMonth = now.getUTCMonth() + 1;
    const currentYear = now.getUTCFullYear();

    let query = supabase
      .from("ProductHistory")
      .select("idProduct, numOfOrders, month, year");

    if (currentDay < 12) {
      const previousMonth = currentMonth === 1 ? 12 : currentMonth - 1;
      const previousYear = currentMonth === 1 ? currentYear - 1 : currentYear;
      query = query.or(
        `and(month.eq.${currentMonth},year.eq.${currentYear}),and(month.eq.${previousMonth},year.eq.${previousYear})`,
      );
    } else {
      query = query.eq("month", currentMonth).eq("year", currentYear);
    }

    const { data: hottestRows, error: hottestError } = await query;

    if (hottestError) {
      return internalErrorResponse();
    }

    let hottestStats = ((hottestRows ?? []) as ProductHistoryRow[]).reduce(
      (acc: { idProduct: number; numOfOrders: number }[], row) => {
        const existing = acc.find((item) =>
          Number(item.idProduct) === Number(row.idProduct)
        );

        if (existing) {
          existing.numOfOrders += Number(row.numOfOrders ?? 0);
        } else {
          acc.push({
            idProduct: Number(row.idProduct),
            numOfOrders: Number(row.numOfOrders ?? 0),
          });
        }

        return acc;
      },
      [],
    );

    if (hottestStats.length === 0) {
      const { data: orderItems, error: orderItemsError } = await supabase
        .from("Item")
        .select("idProduct, quantity");

      if (orderItemsError) {
        return internalErrorResponse();
      }

      hottestStats = ((orderItems ?? []) as OrderItemAggregateRow[]).reduce(
        (acc: { idProduct: number; numOfOrders: number }[], item) => {
          const idProduct = Number(item.idProduct ?? 0);
          if (!idProduct) return acc;

          const existing = acc.find((entry) => entry.idProduct === idProduct);
          if (existing) {
            existing.numOfOrders += Number(item.quantity ?? 0);
          } else {
            acc.push({
              idProduct,
              numOfOrders: Number(item.quantity ?? 0),
            });
          }

          return acc;
        },
        [],
      ).sort((left, right) => right.numOfOrders - left.numOfOrders);
    }

    const availableProductIds = new Set(
      ((products ?? []) as ProductRow[]).map((product) => Number(product.idProduct)),
    );

    const hottestRanking = hottestStats
      .filter((entry) =>
        entry.numOfOrders > 0 && availableProductIds.has(entry.idProduct)
      )
      .sort((left, right) => right.numOfOrders - left.numOfOrders)
      .slice(0, 8)
      .map((entry, index) => ({
        idProduct: entry.idProduct,
        rank: index + 1,
      }));

    return jsonResponse({
      hottestStats: hottestRanking,
      products: ((products ?? []) as ProductRow[]).map((product) => ({
        category: product.ProductCategory?.categoryName ?? "Ostalo",
        idProduct: Number(product.idProduct),
        price: Number(product.price ?? 0),
        productName: product.productName ?? "",
        slika: product.slika ?? null,
      })),
    });
  } catch {
    return internalErrorResponse();
  }
});
