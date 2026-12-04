import { sql } from "@/lib/db";
import { MAX_STOCK, parseWholeUnits } from "@/lib/stock";
import { jsonOk, requireRole } from "../../_helpers";

function readStock(value: unknown, fallback: number): number | Response {
  if (value == null) return fallback;
  const stock = parseWholeUnits(value);
  if (stock == null || stock > MAX_STOCK) {
    return Response.json(
      { error: "Stock must be a whole number, zero or more" },
      { status: 400 },
    );
  }
  return stock;
}

export async function POST(request: Request) {
  const auth = await requireRole(request, ["store_owner", "admin"]);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as {
    name?: string;
    description?: string;
    price?: string | number;
    category?: string;
    imageUrl?: string;
    imageTone?: string;
    stock?: number;
    active?: boolean;
  } | null;

  const name = (body?.name || "").trim();
  const description = (body?.description || "").trim();
  const category = (body?.category || "Grocery").trim();
  const imageUrl = (body?.imageUrl || "").trim();
  const imageTone = (body?.imageTone || "palm").trim();
  const priceCents = Math.round(Number(body?.price) * 100);
  const stock = readStock(body?.stock, 20);
  const active = body?.active !== false;

  if (stock instanceof Response) return stock;
  if (!name || !Number.isFinite(priceCents) || priceCents < 0) {
    return Response.json({ error: "Name and valid price are required" }, { status: 400 });
  }

  const rows = await sql<{ id: number }>(
    `insert into products
      (name, description, price_cents, category, image_url, image_tone, active, stock, updated_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8, now())
     returning id`,
    [name, description, priceCents, category, imageUrl, imageTone, active, stock],
  );

  return jsonOk({ id: rows[0].id });
}

export async function PATCH(request: Request) {
  const auth = await requireRole(request, ["store_owner", "admin"]);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as {
    id?: number;
    name?: string;
    description?: string;
    price?: string | number;
    category?: string;
    imageUrl?: string;
    imageTone?: string;
    stock?: number;
    active?: boolean;
  } | null;

  const id = Number(body?.id);
  if (!Number.isFinite(id)) {
    return Response.json({ error: "Invalid product" }, { status: 400 });
  }

  const name = (body?.name || "").trim();
  const description = (body?.description || "").trim();
  const category = (body?.category || "Grocery").trim();
  const imageUrl = (body?.imageUrl || "").trim();
  const imageTone = (body?.imageTone || "palm").trim();
  const priceCents = Math.round(Number(body?.price) * 100);
  const stock = readStock(body?.stock, 20);
  const active = body?.active !== false;

  if (stock instanceof Response) return stock;
  if (!name || !Number.isFinite(priceCents) || priceCents < 0) {
    return Response.json({ error: "Name and valid price are required" }, { status: 400 });
  }

  await sql(
    `update products set
      name = $2, description = $3, price_cents = $4, category = $5,
      image_url = $6, image_tone = $7, active = $8, stock = $9, updated_at = now()
     where id = $1`,
    [id, name, description, priceCents, category, imageUrl, imageTone, active, stock],
  );

  return jsonOk({ ok: true });
}
