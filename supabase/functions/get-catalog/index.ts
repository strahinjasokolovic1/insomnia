import { handleOptions, internalErrorResponse, jsonResponse } from "../_shared/cors.ts";
import { readJson, requireTableSession } from "../_shared/request.ts";
import { enforceTableRateLimit } from "../_shared/rate-limit.ts";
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

type TonightCountRow = {
  idProduct: number | string;
  total: number | string | null;
};

type ProductTotalRow = {
  idProduct: number | string;
  numOfOrders: number | string | null;
};

function belgradeDate(date: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      day: "numeric",
      month: "numeric",
      timeZone: "Europe/Belgrade",
      year: "numeric",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );

  return {
    day: Number(parts.day),
    month: Number(parts.month),
    year: Number(parts.year),
  };
}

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

    // Per table, not per device: guests behind the club's Wi-Fi share one IP.
    const rateLimitError = await enforceTableRateLimit({
      action: "get_catalog",
      limit: 60,
      tableUuid: session.tableUuid!,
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

    const {
      day: currentDay,
      month: currentMonth,
      year: currentYear,
    } = belgradeDate(new Date());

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
      // All-time totals, kept up to date by a trigger on finished orders.
      const { data: productTotals, error: productTotalsError } = await supabase
        .from("Product")
        .select("idProduct, numOfOrders")
        .eq("available", true)
        .gt("numOfOrders", 0)
        .order("numOfOrders", { ascending: false })
        .limit(8);

      if (productTotalsError) {
        return internalErrorResponse();
      }

      hottestStats = ((productTotals ?? []) as ProductTotalRow[]).map((row) => ({
        idProduct: Number(row.idProduct),
        numOfOrders: Number(row.numOfOrders ?? 0),
      }));
    }

    // Social proof on the menu: how many of each product were ordered tonight.
    const { data: tonightRows, error: tonightError } = await supabase.rpc(
      "guest_tonight_product_counts",
      { p_session_version: session.payload!.sessionVersion },
    );
    if (tonightError) {
      return internalErrorResponse();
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

    const tonightStats = ((tonightRows ?? []) as TonightCountRow[])
      .map((row) => ({
        idProduct: Number(row.idProduct),
        count: Number(row.total ?? 0),
      }))
      .filter((entry) => entry.count > 0 && availableProductIds.has(entry.idProduct));

    return jsonResponse({
      hottestStats: hottestRanking,
      tonightStats,
      products: ((products ?? []) as ProductRow[]).map((product) => ({
        category: product.ProductCategory?.categoryName ?? "Ostalo",
        idProduct: Number(product.idProduct),
        price: Number(product.price ?? 0),
        productName: product.productName ?? "",
        slika: product.slika ?? null,
      })),
    });
  } catch (error) {
    return internalErrorResponse(error);
  }
});
