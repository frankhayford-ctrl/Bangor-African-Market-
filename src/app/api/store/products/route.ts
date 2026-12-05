import { saveProduct } from "@/lib/products";
import { jsonOk, requireRole } from "../../_helpers";

async function writeProduct(request: Request, mode: "create" | "update") {
  const auth = await requireRole(request, ["store_owner", "admin"]);
  if (auth instanceof Response) return auth;

  const body = (await request.json().catch(() => null)) as {
    id?: number;
    name?: string;
    description?: string;
    price?: string | number;
    category?: string;
    imageTone?: string;
    stock?: number;
    active?: boolean;
  } | null;

  const result = await saveProduct(body, mode);
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status });
  }
  return jsonOk(mode === "create" ? { id: result.id } : { ok: true });
}

export async function POST(request: Request) {
  return writeProduct(request, "create");
}

export async function PATCH(request: Request) {
  return writeProduct(request, "update");
}
