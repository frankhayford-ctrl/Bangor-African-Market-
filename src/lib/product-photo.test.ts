import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { before, describe, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import sharp from "sharp";
import { sql } from "./db";
import { productPhotoSrc } from "./product-art";
import {
  DESCRIPTION_MAX,
  DESCRIPTION_TOO_LONG,
  MAX_PHOTO_BYTES,
  PHOTO_LONG_SIDE,
  PHOTO_SVG,
  PHOTO_TOO_LARGE,
  PHOTO_UNREADABLE,
  PHOTO_WRONG_TYPE,
  clientPhotoProblem,
  descriptionLength,
  detectPhotoKind,
  parseProductDescription,
  selectProductRows,
} from "./product-media";
import {
  PHOTO_CACHE_CONTROL,
  buildPhotoResponse,
  processProductPhoto,
  readProductPhoto,
  removeProductPhoto,
  saveProductPhoto,
} from "./product-photo";
import { saveProduct } from "./products";
import type { Product } from "./types";

before(async () => {
  await sql("select 1 as ok");
});

describe("product photos and descriptions", { concurrency: 1 }, () => {
  test("a valid photo is resized, stripped, and stored", async () => {
    const productId = await makeProduct("Photo palm");
    const beforeStock = await stockOf(productId);
    const input = await jpegWithNote(2000, 800, { r: 180, g: 40, b: 30 });
    const beforeMeta = await sharp(input).metadata();
    assert.ok(beforeMeta.exif && beforeMeta.exif.length > 0);

    const processed = await processProductPhoto(input);
    assert.equal(processed.ok, true);
    if (!processed.ok) return;
    assert.equal(processed.contentType, "image/jpeg");
    assert.equal(detectPhotoKind(processed.bytes), "jpeg");
    const after = await sharp(processed.bytes).metadata();
    assert.equal(after.width, PHOTO_LONG_SIDE);
    assert.equal(after.height, 480);
    assert.equal(after.exif, undefined);
    assert.equal(after.orientation, undefined);
    if (input.includes(Buffer.from("44.8016"))) {
      assert.equal(processed.bytes.includes(Buffer.from("44.8016")), false);
    }

    const saved = await saveProductPhoto(owner, productId, input);
    assert.equal(saved.ok, true);
    const stored = await readProductPhoto(productId);
    assert.ok(stored);
    assert.equal(stored?.contentType, "image/jpeg");
    assert.ok(stored && stored.bytes.length > 0);
    assert.equal(detectPhotoKind(stored!.bytes), "jpeg");
    const roundTrip = await sharp(stored!.bytes).metadata();
    assert.equal(roundTrip.exif, undefined);
    assert.equal(Math.max(roundTrip.width ?? 0, roundTrip.height ?? 0), PHOTO_LONG_SIDE);
    assert.equal(await stockOf(productId), beforeStock);

    const listed = await sql<Product>(selectProductRows("where p.id = $1"), [productId]);
    assert.equal(listed[0]?.has_photo, true);
    assert.match(productPhotoSrc(listed[0]), new RegExp(`/api/products/${productId}/photo`));
  });

  test("a tall or wide photo keeps its whole frame", async () => {
    const tall = await bandedJpeg(600, 1800, [
      { left: 0, top: 0, width: 600, height: 240, color: { r: 210, g: 30, b: 30 } },
      { left: 0, top: 240, width: 600, height: 1320, color: { r: 232, g: 214, b: 176 } },
      { left: 0, top: 1560, width: 600, height: 240, color: { r: 20, g: 50, b: 190 } },
    ]);
    const wide = await bandedJpeg(1800, 600, [
      { left: 0, top: 0, width: 240, height: 600, color: { r: 20, g: 150, b: 40 } },
      { left: 240, top: 0, width: 1320, height: 600, color: { r: 232, g: 214, b: 176 } },
      { left: 1560, top: 0, width: 240, height: 600, color: { r: 220, g: 120, b: 20 } },
    ]);

    const tallOut = await processProductPhoto(tall);
    const wideOut = await processProductPhoto(wide);
    assert.equal(tallOut.ok, true);
    assert.equal(wideOut.ok, true);
    if (!tallOut.ok || !wideOut.ok) return;

    const tallMeta = await sharp(tallOut.bytes).metadata();
    const wideMeta = await sharp(wideOut.bytes).metadata();
    assert.equal(tallMeta.width, 400);
    assert.equal(tallMeta.height, PHOTO_LONG_SIDE);
    assert.equal(wideMeta.width, PHOTO_LONG_SIDE);
    assert.equal(wideMeta.height, 400);

    const tallTop = await pixelAt(tallOut.bytes, 20, 8);
    const tallBottom = await pixelAt(tallOut.bytes, 20, 1190);
    assert.ok(tallTop.r > 160 && tallTop.r > tallTop.b + 80, `top ${fmt(tallTop)}`);
    assert.ok(
      tallBottom.b > 140 && tallBottom.b > tallBottom.r + 60,
      `bottom ${fmt(tallBottom)}`,
    );

    const wideLeft = await pixelAt(wideOut.bytes, 8, 20);
    const wideRight = await pixelAt(wideOut.bytes, 1190, 20);
    assert.ok(wideLeft.g > 110 && wideLeft.g > wideLeft.r + 40, `left ${fmt(wideLeft)}`);
    assert.ok(wideRight.r > 160 && wideRight.r > wideRight.b + 80, `right ${fmt(wideRight)}`);
  });

  test("png and webp are accepted and a small photo is not enlarged", async () => {
    const png = await sharp({
      create: { width: 40, height: 30, channels: 4, background: { r: 0, g: 70, b: 180, alpha: 1 } },
    })
      .png()
      .toBuffer();
    const webp = await sharp({
      create: { width: 50, height: 50, channels: 3, background: { r: 20, g: 140, b: 60 } },
    })
      .webp()
      .toBuffer();
    assert.equal(detectPhotoKind(png), "png");
    assert.equal(detectPhotoKind(webp), "webp");

    const pngOut = await processProductPhoto(png);
    const webpOut = await processProductPhoto(webp);
    assert.equal(pngOut.ok && pngOut.contentType, "image/png");
    assert.equal(webpOut.ok && webpOut.contentType, "image/webp");
    if (pngOut.ok) {
      const meta = await sharp(pngOut.bytes).metadata();
      assert.equal(meta.width, 40);
      assert.equal(meta.height, 30);
    }
  });

  test("svg, gif, and other files are rejected", async () => {
    const svg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>`,
    );
    const xmlSvg = Buffer.from(
      `<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"></svg>`,
    );
    const gif = Buffer.from("GIF89a" + "not-a-real-gif");
    const pdf = Buffer.from("%PDF-1.4 not a photo");
    for (const file of [svg, xmlSvg]) {
      const result = await processProductPhoto(file);
      assert.equal(result.ok, false);
      if (!result.ok) assert.equal(result.error, PHOTO_SVG);
    }
    for (const file of [gif, pdf, Buffer.from("hello")]) {
      const result = await processProductPhoto(file);
      assert.equal(result.ok, false);
      if (!result.ok) assert.equal(result.error, PHOTO_WRONG_TYPE);
    }
    const broken = Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x11]);
    const unreadable = await processProductPhoto(broken);
    assert.equal(unreadable.ok, false);
    if (!unreadable.ok) assert.equal(unreadable.error, PHOTO_UNREADABLE);

    assert.equal(
      clientPhotoProblem({ size: 20, type: "image/svg+xml", name: "icon.svg" }),
      PHOTO_SVG,
    );
    assert.equal(
      clientPhotoProblem({ size: 20, type: "image/gif", name: "anim.gif" }),
      PHOTO_WRONG_TYPE,
    );
    assert.equal(
      clientPhotoProblem({ size: 20, type: "image/jpeg", name: "palm.jpg" }),
      null,
    );
  });

  test("a photo over 5 MB is rejected before it is stored", async () => {
    const huge = Buffer.alloc(MAX_PHOTO_BYTES + 1);
    huge[0] = 0xff;
    huge[1] = 0xd8;
    huge[2] = 0xff;
    const result = await processProductPhoto(huge);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.error, PHOTO_TOO_LARGE);
    assert.equal(
      clientPhotoProblem({ size: MAX_PHOTO_BYTES + 1, type: "image/jpeg", name: "big.jpg" }),
      PHOTO_TOO_LARGE,
    );

    const productId = await makeProduct("Too big");
    const saved = await saveProductPhoto(owner, productId, huge);
    assert.equal(saved.ok, false);
    if (!saved.ok) assert.equal(saved.error, PHOTO_TOO_LARGE);
    assert.equal(await photoCount(productId), 0);
  });

  test("a shopper or driver cannot upload, replace, or remove a photo", async () => {
    const productId = await makeProduct("Guarded");
    const jpeg = await solidJpeg(24, 24, { r: 10, g: 120, b: 40 });
    for (const role of ["shopper", "driver"] as const) {
      const upload = await saveProductPhoto({ role }, productId, jpeg);
      assert.equal(upload.ok, false);
      if (!upload.ok) assert.equal(upload.status, 403);
      const removed = await removeProductPhoto({ role }, productId);
      assert.equal(removed.ok, false);
      if (!removed.ok) assert.equal(removed.status, 403);
    }
    assert.equal(await photoCount(productId), 0);

    const adminSaved = await saveProductPhoto({ role: "admin" }, productId, jpeg);
    assert.equal(adminSaved.ok, true);
    assert.equal(await photoCount(productId), 1);
  });

  test("replace swaps the stored photo and remove clears it", async () => {
    const productId = await makeProduct("Replace me");
    await sql("update products set image_url = $2 where id = $1", [
      productId,
      "https://example.com/old.jpg",
    ]);
    const first = await solidJpeg(80, 60, { r: 200, g: 30, b: 30 });
    const second = await sharp({
      create: { width: 70, height: 70, channels: 3, background: { r: 20, g: 40, b: 180 } },
    })
      .png()
      .toBuffer();

    assert.equal((await saveProductPhoto(owner, productId, first)).ok, true);
    const original = await readProductPhoto(productId);
    assert.equal(original?.contentType, "image/jpeg");

    assert.equal((await saveProductPhoto(owner, productId, second)).ok, true);
    assert.equal(await photoCount(productId), 1);
    const replaced = await readProductPhoto(productId);
    assert.equal(replaced?.contentType, "image/png");
    assert.notEqual(replaced?.bytes.equals(original!.bytes), true);
    const urlAfterReplace = await sql<{ image_url: string }>(
      "select image_url from products where id = $1",
      [productId],
    );
    assert.equal(urlAfterReplace[0]?.image_url, "");

    await sql("update products set image_url = $2 where id = $1", [
      productId,
      "https://example.com/again.jpg",
    ]);
    const textSave = await saveProduct({
      id: productId,
      name: "Replace me",
      description: "Still plain text",
      price: "3.50",
      category: "Grocery",
      imageTone: "palm",
      stock: 4,
      active: true,
    }, "update");
    assert.equal(textSave.ok, true);
    const urlAfterText = await sql<{ image_url: string }>(
      "select image_url from products where id = $1",
      [productId],
    );
    assert.equal(urlAfterText[0]?.image_url, "https://example.com/again.jpg");

    assert.equal((await removeProductPhoto(owner, productId)).ok, true);
    assert.equal(await readProductPhoto(productId), null);
    assert.equal(await photoCount(productId), 0);
    const urlAfterRemove = await sql<{ image_url: string }>(
      "select image_url from products where id = $1",
      [productId],
    );
    assert.equal(urlAfterRemove[0]?.image_url, "");
    const listed = await sql<Product>(selectProductRows("where p.id = $1"), [productId]);
    assert.equal(listed[0]?.has_photo, false);
    assert.equal(productPhotoSrc(listed[0]), "");
  });

  test("descriptions stay plain text and stop at 280 characters", async () => {
    assert.equal(descriptionLength("👍"), 1);
    const markup = `<script>alert("x")</script> & tomatoes`;
    const parsed = parseProductDescription(`  ${markup}  `);
    assert.equal(parsed.ok, true);
    if (parsed.ok) assert.equal(parsed.description, markup);
    const nulled = parseProductDescription("a\u0000b");
    assert.equal(nulled.ok, true);
    if (nulled.ok) assert.equal(nulled.description, "ab");
    assert.equal(parseProductDescription(12).ok, false);

    const productId = await makeProduct("Described");
    const exact = "a".repeat(DESCRIPTION_MAX);
    const saved = await saveProduct(fields(productId, exact), "update");
    assert.equal(saved.ok, true);
    const row = await sql<{ description: string }>(
      "select description from products where id = $1",
      [productId],
    );
    assert.equal(row[0]?.description, exact);

    const tooLong = await saveProduct(fields(productId, "b".repeat(DESCRIPTION_MAX + 1)), "update");
    assert.equal(tooLong.ok, false);
    if (!tooLong.ok) {
      assert.equal(tooLong.status, 400);
      assert.equal(tooLong.error, DESCRIPTION_TOO_LONG);
    }
    const still = await sql<{ description: string }>(
      "select description from products where id = $1",
      [productId],
    );
    assert.equal(still[0]?.description, exact);

    const emojis = "👍".repeat(DESCRIPTION_MAX);
    assert.equal((await saveProduct(fields(productId, emojis), "update")).ok, true);
    const tooMany = await saveProduct(fields(productId, "👍".repeat(DESCRIPTION_MAX + 1)), "update");
    assert.equal(tooMany.ok, false);

    const html = await saveProduct(fields(productId, markup), "update");
    assert.equal(html.ok, true);
    const stored = await sql<{ description: string }>(
      "select description from products where id = $1",
      [productId],
    );
    assert.equal(stored[0]?.description, markup);

    await assert.rejects(() =>
      sql("update products set description = $2 where id = $1", [
        productId,
        "c".repeat(DESCRIPTION_MAX + 1),
      ]),
    );

    const blank = await saveProduct(fields(productId, "   "), "update");
    assert.equal(blank.ok, true);
    const emptied = await sql<{ description: string }>(
      "select description from products where id = $1",
      [productId],
    );
    assert.equal(emptied[0]?.description, "");
  });

  test("the migration does not cut a description that is already long", async () => {
    const init = await readFile("migrations/001_init.sql", "utf8");
    const photos = await readFile("migrations/005_product_photos.sql", "utf8");
    const long = "n".repeat(300);

    const existing = new PGlite();
    await existing.exec(init);
    await existing.query(
      "insert into products (name, price_cents, description) values ('Old stew', 100, $1)",
      [long],
    );
    await existing.exec(photos);
    await existing.exec(photos);
    const kept = await existing.query<{ description: string }>(
      "select description from products where name = 'Old stew'",
    );
    assert.equal(kept.rows[0]?.description, long);
    await existing.query("update products set description = $1 where name = 'Old stew'", [
      "m".repeat(300),
    ]);

    const fresh = new PGlite();
    await fresh.exec(init);
    await fresh.exec(photos);
    await assert.rejects(() =>
      fresh.query(
        "insert into products (name, price_cents, description) values ('New', 100, $1)",
        ["z".repeat(DESCRIPTION_MAX + 1)],
      ),
    );
    await existing.close();
    await fresh.close();
  });

  test("a saved photo is served with an image type and a public cache header", async () => {
    const productId = await makeProduct("Served palm");
    const jpeg = await solidJpeg(32, 32, { r: 210, g: 90, b: 20 });
    assert.equal((await saveProductPhoto(owner, productId, jpeg)).ok, true);
    const stored = await readProductPhoto(productId);
    assert.ok(stored);
    if (!stored) return;
    const response = buildPhotoResponse(stored);
    assert.equal(response.headers.get("content-type"), "image/jpeg");
    assert.equal(response.headers.get("cache-control"), PHOTO_CACHE_CONTROL);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(detectPhotoKind(Buffer.from(await response.arrayBuffer())), "jpeg");
  });

  test("shop pages render the description as text", () => {
    const home = readFileSync("src/app/page.tsx", "utf8");
    const detail = readFileSync("src/app/products/[id]/page.tsx", "utf8");
    assert.equal(home.includes("dangerouslySetInnerHTML"), false);
    assert.equal(detail.includes("dangerouslySetInnerHTML"), false);
    assert.match(home, /\{product\.description\}/);
    assert.match(detail, /\{product\.description\}/);
  });
});

const owner = { role: "store_owner" as const };

async function makeProduct(name: string) {
  const saved = await saveProduct(
    {
      name: `${name} ${Date.now()}-${Math.random().toString(16).slice(2)}`,
      description: "Starter note",
      price: "4.00",
      category: "Grocery",
      imageTone: "palm",
      stock: 6,
      active: true,
    },
    "create",
  );
  assert.equal(saved.ok, true);
  if (!saved.ok) throw new Error("could not create product");
  return saved.id;
}

function fields(id: number, description: string) {
  return {
    id,
    name: "Described item",
    description,
    price: "2.00",
    category: "Grocery",
    imageTone: "palm",
    stock: 6,
    active: true,
  };
}

async function stockOf(productId: number) {
  const rows = await sql<{ stock: number }>(
    "select stock from products where id = $1",
    [productId],
  );
  return Number(rows[0]?.stock);
}

async function photoCount(productId: number) {
  const rows = await sql<{ count: string }>(
    "select count(*)::text as count from product_photos where product_id = $1",
    [productId],
  );
  return Number(rows[0]?.count ?? 0);
}

async function bandedJpeg(
  width: number,
  height: number,
  bands: {
    left: number;
    top: number;
    width: number;
    height: number;
    color: { r: number; g: number; b: number };
  }[],
) {
  const layers = await Promise.all(
    bands.map(async (band) => ({
      input: await sharp({
        create: {
          width: band.width,
          height: band.height,
          channels: 3,
          background: band.color,
        },
      })
        .jpeg()
        .toBuffer(),
      left: band.left,
      top: band.top,
    })),
  );
  return sharp({
    create: { width, height, channels: 3, background: { r: 0, g: 0, b: 0 } },
  })
    .composite(layers)
    .jpeg()
    .toBuffer();
}

async function pixelAt(bytes: Buffer, x: number, y: number) {
  const { data } = await sharp(bytes)
    .extract({ left: x, top: y, width: 1, height: 1 })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { r: data[0] ?? 0, g: data[1] ?? 0, b: data[2] ?? 0 };
}

function fmt(pixel: { r: number; g: number; b: number }) {
  return `${pixel.r},${pixel.g},${pixel.b}`;
}

async function solidJpeg(width: number, height: number, rgb: { r: number; g: number; b: number }) {
  return sharp({
    create: { width, height, channels: 3, background: rgb },
  })
    .jpeg()
    .toBuffer();
}

async function jpegWithNote(
  width: number,
  height: number,
  rgb: { r: number; g: number; b: number },
) {
  const plain = await solidJpeg(width, height, rgb);
  return sharp(plain)
    .withExif({
      IFD0: { ImageDescription: "lat 44.8016 lon -68.7778" },
    })
    .withMetadata({ orientation: 1 })
    .jpeg()
    .toBuffer();
}
