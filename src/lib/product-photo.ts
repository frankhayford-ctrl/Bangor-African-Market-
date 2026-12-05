import sharp from "sharp";
import { withTransaction, sql } from "./db";
import {
  MAX_PHOTO_BYTES,
  PHOTO_FORBIDDEN,
  PHOTO_LONG_SIDE,
  PHOTO_MISSING,
  PHOTO_SVG,
  PHOTO_TOO_LARGE,
  PHOTO_UNREADABLE,
  PHOTO_WRONG_TYPE,
  contentTypeForKind,
  detectPhotoKind,
  looksLikeSvg,
  type PhotoKind,
} from "./product-media";
import type { Role } from "./types";

export const PHOTO_CACHE_CONTROL = "public, max-age=86400";

export type PhotoActor = { role: Role };

export type StoredPhoto = {
  bytes: Buffer;
  contentType: "image/jpeg" | "image/png" | "image/webp";
  updatedAt: string;
};

type PhotoFailure = { ok: false; status: number; error: string };

function staffOnly(actor: PhotoActor): PhotoFailure | null {
  if (actor.role === "store_owner" || actor.role === "admin") return null;
  return { ok: false, status: 403, error: PHOTO_FORBIDDEN };
}

function asBytes(value: Uint8Array | Buffer): Uint8Array {
  return value instanceof Uint8Array ? value : new Uint8Array(value);
}

export function bytesFromDb(value: unknown): Buffer | null {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  }
  if (typeof value === "string") {
    const hex = value.startsWith("\\x") ? value.slice(2) : value;
    if (hex.length > 0 && hex.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(hex)) {
      return Buffer.from(hex, "hex");
    }
  }
  return null;
}

/**
 * Check the file signature, scale the long side down to about 1200 pixels
 * without cropping (fit inside, full aspect ratio kept), and re-encode so
 * EXIF (including location) is not kept.
 */
export async function processProductPhoto(
  input: Uint8Array | Buffer,
): Promise<
  | { ok: true; bytes: Buffer; contentType: StoredPhoto["contentType"]; kind: PhotoKind }
  | { ok: false; error: string }
> {
  const bytes = asBytes(input);
  if (bytes.byteLength > MAX_PHOTO_BYTES) {
    return { ok: false, error: PHOTO_TOO_LARGE };
  }
  if (looksLikeSvg(bytes)) return { ok: false, error: PHOTO_SVG };
  const kind = detectPhotoKind(bytes);
  if (!kind) return { ok: false, error: PHOTO_WRONG_TYPE };

  try {
    const source = sharp(bytes, {
      failOn: "error",
      limitInputPixels: 40_000_000,
      animated: false,
      pages: 1,
      sequentialRead: true,
    });
    const meta = await source.metadata();
    if (meta.format !== kind) return { ok: false, error: PHOTO_WRONG_TYPE };

    const pipeline = sharp(bytes, {
      failOn: "error",
      limitInputPixels: 40_000_000,
      animated: false,
      pages: 1,
      sequentialRead: true,
    })
      .rotate()
      .resize({
        width: PHOTO_LONG_SIDE,
        height: PHOTO_LONG_SIDE,
        // `inside` scales down until both sides fit. It does not crop.
        fit: "inside",
        withoutEnlargement: true,
      });

    const output =
      kind === "jpeg"
        ? await pipeline.jpeg({ quality: 82, mozjpeg: true }).toBuffer()
        : kind === "png"
          ? await pipeline.png({ compressionLevel: 9 }).toBuffer()
          : await pipeline.webp({ quality: 82 }).toBuffer();

    if (detectPhotoKind(output) !== kind) {
      return { ok: false, error: PHOTO_UNREADABLE };
    }
    const checked = await sharp(output).metadata();
    const longSide = Math.max(checked.width ?? 0, checked.height ?? 0);
    if (!checked.width || !checked.height || longSide > PHOTO_LONG_SIDE) {
      return { ok: false, error: PHOTO_UNREADABLE };
    }
    return {
      ok: true,
      bytes: output,
      contentType: contentTypeForKind(kind),
      kind,
    };
  } catch {
    return { ok: false, error: PHOTO_UNREADABLE };
  }
}

export async function saveProductPhoto(
  actor: PhotoActor,
  productId: number,
  input: Uint8Array | Buffer,
): Promise<{ ok: true; contentType: StoredPhoto["contentType"] } | PhotoFailure> {
  const denied = staffOnly(actor);
  if (denied) return denied;
  if (!Number.isInteger(productId) || productId <= 0) {
    return { ok: false, status: 400, error: PHOTO_MISSING };
  }

  const processed = await processProductPhoto(input);
  if (!processed.ok) return { ok: false, status: 400, error: processed.error };

  let found = false;
  await withTransaction(async (run) => {
    const rows = await run<{ id: number }>(
      "select id from products where id = $1",
      [productId],
    );
    if (!rows[0]) return;
    found = true;
    await run(
      `insert into product_photos (product_id, content_type, bytes, updated_at)
       values ($1, $2, $3, now())
       on conflict (product_id) do update
         set content_type = excluded.content_type,
             bytes = excluded.bytes,
             updated_at = now()`,
      [productId, processed.contentType, new Uint8Array(processed.bytes)],
    );
    await run(
      "update products set image_url = '', updated_at = now() where id = $1",
      [productId],
    );
  });

  if (!found) return { ok: false, status: 404, error: PHOTO_MISSING };
  return { ok: true, contentType: processed.contentType };
}

export async function removeProductPhoto(
  actor: PhotoActor,
  productId: number,
): Promise<{ ok: true } | PhotoFailure> {
  const denied = staffOnly(actor);
  if (denied) return denied;
  if (!Number.isInteger(productId) || productId <= 0) {
    return { ok: false, status: 400, error: PHOTO_MISSING };
  }

  let found = false;
  await withTransaction(async (run) => {
    const rows = await run<{ id: number }>(
      "select id from products where id = $1",
      [productId],
    );
    if (!rows[0]) return;
    found = true;
    await run("delete from product_photos where product_id = $1", [productId]);
    await run(
      "update products set image_url = '', updated_at = now() where id = $1",
      [productId],
    );
  });

  if (!found) return { ok: false, status: 404, error: PHOTO_MISSING };
  return { ok: true };
}

export async function readProductPhoto(productId: number): Promise<StoredPhoto | null> {
  if (!Number.isInteger(productId) || productId <= 0) return null;
  const rows = await sql<{
    bytes: unknown;
    content_type: string;
    updated_at: unknown;
  }>(
    "select bytes, content_type, updated_at from product_photos where product_id = $1",
    [productId],
  );
  const row = rows[0];
  if (!row) return null;
  if (
    row.content_type !== "image/jpeg" &&
    row.content_type !== "image/png" &&
    row.content_type !== "image/webp"
  ) {
    return null;
  }
  const bytes = bytesFromDb(row.bytes);
  if (!bytes || bytes.length === 0) return null;
  const updatedAt =
    row.updated_at instanceof Date
      ? row.updated_at.toISOString()
      : String(row.updated_at ?? "");
  return { bytes, contentType: row.content_type, updatedAt };
}

export function buildPhotoResponse(photo: StoredPhoto): Response {
  return new Response(new Uint8Array(photo.bytes), {
    status: 200,
    headers: {
      "content-type": photo.contentType,
      "content-length": String(photo.bytes.length),
      "cache-control": PHOTO_CACHE_CONTROL,
      "x-content-type-options": "nosniff",
      "content-disposition": "inline",
    },
  });
}
