/** Shop copy and photo rules shared by the form and the server. No image decoder here. */

export const DESCRIPTION_MAX = 280;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
export const PHOTO_LONG_SIDE = 1200;

export const PHOTO_TOO_LARGE =
  "That photo is too large. Please use one under 5 MB.";
export const PHOTO_WRONG_TYPE =
  "Please use a JPEG, PNG, or WebP photo.";
export const PHOTO_SVG =
  "SVG files are not accepted. Please use a JPEG, PNG, or WebP photo.";
export const PHOTO_UNREADABLE =
  "We couldn't read that photo. Try a different JPEG, PNG, or WebP.";
export const PHOTO_CHOOSE = "Choose a photo to upload.";
export const PHOTO_FORBIDDEN = "Only the store owner can change product photos.";
export const PHOTO_MISSING = "That product could not be found.";
export const DESCRIPTION_TOO_LONG = `Keep the description to ${DESCRIPTION_MAX} characters or fewer`;

export type PhotoKind = "jpeg" | "png" | "webp";

export function descriptionLength(value: string): number {
  return Array.from(value).length;
}

export function clampDescription(value: string): string {
  const chars = Array.from(value);
  if (chars.length <= DESCRIPTION_MAX) return value;
  return chars.slice(0, DESCRIPTION_MAX).join("");
}

/** Plain text only. Blank is allowed. HTML is not interpreted; it is stored as text. */
export function parseProductDescription(
  value: unknown,
): { ok: true; description: string } | { ok: false; error: string } {
  if (value == null) return { ok: true, description: "" };
  if (typeof value !== "string") {
    return { ok: false, error: "Description must be plain text" };
  }
  const description = value.replace(/\u0000/g, "").trim();
  if (descriptionLength(description) > DESCRIPTION_MAX) {
    return { ok: false, error: DESCRIPTION_TOO_LONG };
  }
  return { ok: true, description };
}

export function detectPhotoKind(bytes: Uint8Array): PhotoKind | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  return null;
}

export function looksLikeSvg(bytes: Uint8Array): boolean {
  const head = new TextDecoder()
    .decode(bytes.subarray(0, 512))
    .trim()
    .toLowerCase();
  return (
    head.startsWith("<svg") ||
    head.startsWith("<?xml") ||
    head.startsWith("<!doctype svg")
  );
}

export function contentTypeForKind(kind: PhotoKind): "image/jpeg" | "image/png" | "image/webp" {
  if (kind === "jpeg") return "image/jpeg";
  if (kind === "png") return "image/png";
  return "image/webp";
}

/** Early check in the browser. The server still checks the file signature. */
export function clientPhotoProblem(file: {
  size: number;
  type: string;
  name: string;
}): string | null {
  if (file.size <= 0) return PHOTO_CHOOSE;
  if (file.size > MAX_PHOTO_BYTES) return PHOTO_TOO_LARGE;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  if (type === "image/svg+xml" || name.endsWith(".svg")) return PHOTO_SVG;
  if (
    type === "image/jpeg" ||
    type === "image/jpg" ||
    type === "image/png" ||
    type === "image/webp"
  ) {
    return null;
  }
  if (
    !type &&
    (name.endsWith(".jpg") ||
      name.endsWith(".jpeg") ||
      name.endsWith(".png") ||
      name.endsWith(".webp"))
  ) {
    return null;
  }
  if (!type && !name.includes(".")) return null;
  return PHOTO_WRONG_TYPE;
}

export function parseProductId(value: unknown): number | null {
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value <= 0) return null;
    return value;
  }
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  if (!Number.isSafeInteger(id)) return null;
  return id;
}

/** fixedSuffix is SQL written in this repo, never text from a request. */
export function selectProductRows(fixedSuffix: string): string {
  return `select p.id, p.name, p.description, p.price_cents, p.category,
      p.image_url, p.image_tone, p.active, p.stock, p.created_at, p.updated_at,
      (ph.product_id is not null) as has_photo
    from products p
    left join product_photos ph on ph.product_id = p.id
    ${fixedSuffix}`;
}
