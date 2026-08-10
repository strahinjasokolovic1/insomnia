import { handleOptions, jsonResponse } from "../_shared/cors.ts";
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
  [key: string]: unknown;
};

Deno.serve(async (request) => {
  const optionsResponse = handleOptions(request);
  if (optionsResponse) return optionsResponse;

  try {
    const supabase = createAdminClient();
    const { data: products, error: productsError } = await supabase
      .from("Product")
      .select("*, ProductCategory:idProductCategoryFK (categoryName)");

    if (productsError) {
      return jsonResponse({ error: productsError.message }, { status: 500 });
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
      return jsonResponse({ error: hottestError.message }, { status: 500 });
    }

    const hottestStats = ((hottestRows ?? []) as ProductHistoryRow[]).reduce(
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

    return jsonResponse({
      hottestStats,
      products: ((products ?? []) as ProductRow[]).map((product) => ({
        ...product,
        category: product.ProductCategory?.categoryName ?? "Ostalo",
      })),
    });
  } catch (error) {
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Unexpected error." },
      { status: 500 },
    );
  }
});
