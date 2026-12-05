import { jsonOk, requireRole } from "../../../_helpers";
import {
  MAX_PHOTO_BYTES,
  PHOTO_CHOOSE,
  PHOTO_TOO_LARGE,
  parseProductId,
} from "@/lib/product-media";
import {
  buildPhotoResponse,
  readProductPhoto,
  removeProductPhoto,
  saveProductPhoto,
} from "@/lib/product-photo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

function photoError(status: number, error: string) {
  return Response.json(
    { error },
    { status, headers: { "cache-control": "private, no-store" } },
  );
}

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  const productId = parseProductId(id);
  if (productId == null) {
    return new Response("Not found", {
      status: 404,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }
  const photo = await readProductPhoto(productId);
  if (!photo) {
    return new Response("Not found", {
      status: 404,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }
  return buildPhotoResponse(photo);
}

export async function POST(request: Request, { params }: RouteContext) {
  const auth = await requireRole(request, ["store_owner", "admin"]);
  if (auth instanceof Response) return auth;

  const { id } = await params;
  const productId = parseProductId(id);
  if (productId == null) return photoError(404, "That product could not be found.");

  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_PHOTO_BYTES + 64 * 1024) return photoError(400, PHOTO_TOO_LARGE);

  const form = await request.formData().catch(() => null);
  const entry = form?.get("photo");
  if (typeof entry === "string" || !(entry instanceof Blob)) {
    return photoError(400, PHOTO_CHOOSE);
  }
  if (entry.size > MAX_PHOTO_BYTES) return photoError(400, PHOTO_TOO_LARGE);

  const bytes = new Uint8Array(await entry.arrayBuffer());
  const result = await saveProductPhoto(auth.profile, productId, bytes);
  if (!result.ok) return photoError(result.status, result.error);
  return jsonOk({ ok: true, contentType: result.contentType });
}

export async function DELETE(request: Request, { params }: RouteContext) {
  const auth = await requireRole(request, ["store_owner", "admin"]);
  if (auth instanceof Response) return auth;

  const { id } = await params;
  const productId = parseProductId(id);
  if (productId == null) return photoError(404, "That product could not be found.");

  const result = await removeProductPhoto(auth.profile, productId);
  if (!result.ok) return photoError(result.status, result.error);
  return jsonOk({ ok: true });
}
