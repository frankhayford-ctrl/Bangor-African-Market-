import { sql } from "./db";
import { parseProductDescription } from "./product-media";
import { MAX_STOCK, parseWholeUnits } from "./stock";

type ProductBody = {
  id?: unknown;
  name?: unknown;
  description?: unknown;
  price?: unknown;
  category?: unknown;
  imageTone?: unknown;
  stock?: unknown;
  active?: unknown;
};

export type ProductSaveResult =
  | { ok: true; id: number }
  | { ok: false; status: number; error: string };

function readStock(
  value: unknown,
  fallback: number,
): number | { ok: false; status: 400; error: string } {
  if (value == null) return fallback;
  const stock = parseWholeUnits(value);
  if (stock == null || stock > MAX_STOCK) {
    return {
      ok: false,
      status: 400,
      error: "Stock must be a whole number, zero or more",
    };
  }
  return stock;
}

/**
 * Create or update the text fields on a product.
 * A photo URL in the body is ignored. Photos are uploaded separately.
 */
export async function saveProduct(
  body: ProductBody | null,
  mode: "create" | "update",
): Promise<ProductSaveResult> {
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const description = parseProductDescription(
    body && "description" in body ? body.description : "",
  );
  if (!description.ok) return { ok: false, status: 400, error: description.error };

  const category =
    typeof body?.category === "string" && body.category.trim()
      ? body.category.trim()
      : "Grocery";
  const imageTone =
    typeof body?.imageTone === "string" && body.imageTone.trim()
      ? body.imageTone.trim()
      : "palm";
  const priceCents = Math.round(Number(body?.price) * 100);
  const stock = readStock(body?.stock, 20);
  if (typeof stock !== "number") return stock;
  const active = body?.active !== false;

  if (!name || !Number.isFinite(priceCents) || priceCents < 0) {
    return { ok: false, status: 400, error: "Name and valid price are required" };
  }

  if (mode === "create") {
    const rows = await sql<{ id: number }>(
      `insert into products
        (name, description, price_cents, category, image_url, image_tone, active, stock, updated_at)
       values ($1, $2, $3, $4, '', $5, $6, $7, now())
       returning id`,
      [name, description.description, priceCents, category, imageTone, active, stock],
    );
    return { ok: true, id: rows[0].id };
  }

  const id = typeof body?.id === "number" ? body.id : Number(body?.id);
  if (!Number.isInteger(id) || id <= 0) {
    return { ok: false, status: 400, error: "Invalid product" };
  }

  const updated = await sql<{ id: number }>(
    `update products set
      name = $2, description = $3, price_cents = $4, category = $5,
      image_tone = $6, active = $7, stock = $8, updated_at = now()
     where id = $1
     returning id`,
    [id, name, description.description, priceCents, category, imageTone, active, stock],
  );
  if (!updated[0]) {
    return { ok: false, status: 404, error: "That product could not be found" };
  }
  return { ok: true, id };
}
