-- Ping clients when catalog or waiter status changes, without exposing row data.
-- Public broadcasts are used because the Data API is locked down and postgres_changes
-- would not reach the anon client.

CREATE OR REPLACE FUNCTION public.broadcast_catalog_refresh()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM realtime.send(
    jsonb_build_object('reason', 'catalog'),
    'refresh',
    'catalog',
    false
  );
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS product_broadcast_catalog_refresh ON "Product";
CREATE TRIGGER product_broadcast_catalog_refresh
AFTER INSERT OR DELETE ON "Product"
FOR EACH ROW
EXECUTE FUNCTION public.broadcast_catalog_refresh();

DROP TRIGGER IF EXISTS product_broadcast_catalog_update ON "Product";
CREATE TRIGGER product_broadcast_catalog_update
AFTER UPDATE OF "available", "price", "productName", "slika", "idProductCategoryFK" ON "Product"
FOR EACH ROW
WHEN (
  OLD."available" IS DISTINCT FROM NEW."available"
  OR OLD."price" IS DISTINCT FROM NEW."price"
  OR OLD."productName" IS DISTINCT FROM NEW."productName"
  OR OLD."slika" IS DISTINCT FROM NEW."slika"
  OR OLD."idProductCategoryFK" IS DISTINCT FROM NEW."idProductCategoryFK"
)
EXECUTE FUNCTION public.broadcast_catalog_refresh();

CREATE OR REPLACE FUNCTION public.broadcast_table_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM realtime.send(
    jsonb_build_object(
      'idTable', NEW."idTable",
      'waiterCall', NEW."waiterCall"
    ),
    'refresh',
    'table:' || NEW."uuid"::text,
    false
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS table_broadcast_status ON "Table";
CREATE TRIGGER table_broadcast_status
AFTER UPDATE OF "waiterCall" ON "Table"
FOR EACH ROW
WHEN (OLD."waiterCall" IS DISTINCT FROM NEW."waiterCall")
EXECUTE FUNCTION public.broadcast_table_status();
