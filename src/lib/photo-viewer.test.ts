import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import {
  MAX_PHOTO_ZOOM,
  MIN_PHOTO_ZOOM,
  PHOTO_ZOOM_STEP,
  nextPhotoZoom,
  panForZoom,
  zoomFromPinch,
  zoomFromWheel,
} from "./photo-viewer";

describe("photo viewer zoom and pan", () => {
  test("buttons zoom in steps and stop at the limits", () => {
    assert.equal(nextPhotoZoom(1, "in"), PHOTO_ZOOM_STEP);
    assert.equal(nextPhotoZoom(PHOTO_ZOOM_STEP, "out"), MIN_PHOTO_ZOOM);
    assert.equal(nextPhotoZoom(1, "out"), MIN_PHOTO_ZOOM);
    assert.equal(nextPhotoZoom(MAX_PHOTO_ZOOM, "in"), MAX_PHOTO_ZOOM);
    assert.equal(nextPhotoZoom(Number.NaN, "in"), MIN_PHOTO_ZOOM);
  });

  test("mouse wheel up zooms in and wheel down zooms out", () => {
    assert.equal(zoomFromWheel(1, -100), PHOTO_ZOOM_STEP);
    assert.equal(zoomFromWheel(2, 100), 2 / PHOTO_ZOOM_STEP);
    assert.equal(zoomFromWheel(1, 100), MIN_PHOTO_ZOOM);
    assert.equal(zoomFromWheel(MAX_PHOTO_ZOOM, -400), MAX_PHOTO_ZOOM);
    assert.equal(zoomFromWheel(1.5, 0), 1.5);
  });

  test("pinch scales from the starting distance and clamps", () => {
    assert.equal(zoomFromPinch(1, 100, 200), 2);
    assert.equal(zoomFromPinch(2, 80, 40), 1);
    assert.equal(zoomFromPinch(3, 50, 200), MAX_PHOTO_ZOOM);
    assert.equal(zoomFromPinch(2, 0, 40), 2);
  });

  test("pan is limited to the leftover frame and clears at 1x", () => {
    const frame = { width: 400, height: 200 };
    assert.deepEqual(panForZoom({ x: 40, y: 20 }, 1, frame), { x: 0, y: 0 });
    assert.deepEqual(panForZoom({ x: 500, y: -500 }, 2, frame), {
      x: 200,
      y: -100,
    });
    assert.deepEqual(panForZoom({ x: 10, y: -10 }, 2, frame), { x: 10, y: -10 });
    assert.deepEqual(panForZoom({ x: 5, y: 5 }, 3, { width: 0, height: 0 }), {
      x: 0,
      y: 0,
    });
  });
});

describe("product photo frames", () => {
  test("shop, detail, owner preview, and owner list show the whole photo", () => {
    const art = readFileSync("src/components/ProductArt.tsx", "utf8");
    const drop = readFileSync("src/components/PhotoDropzone.tsx", "utf8");
    const shop = readFileSync("src/components/ShopProductPhoto.tsx", "utf8");
    const viewer = readFileSync("src/components/ProductPhotoViewer.tsx", "utf8");
    const home = readFileSync("src/app/page.tsx", "utf8");
    const detail = readFileSync("src/app/products/[id]/page.tsx", "utf8");
    const ownerList = readFileSync("src/app/store/products/page.tsx", "utf8");
    const resize = readFileSync("src/lib/product-photo.ts", "utf8");

    for (const source of [art, drop]) {
      assert.match(source, /object-contain/);
      assert.equal(source.includes("object-cover"), false);
      assert.match(source, /bg-\[#e4ded0\]/);
    }
    assert.match(resize, /fit:\s*"inside"/);
    assert.equal(resize.includes('fit: "cover"'), false);

    assert.match(home, /ShopProductPhoto/);
    assert.match(detail, /ShopProductPhoto/);
    assert.match(shop, /onClick=\{openFromClick\}/);
    assert.match(shop, /onDoubleClick/);
    assert.equal(shop.includes("pointer: coarse"), false);
    assert.match(
      shop,
      /function openFromClick[\s\S]*preventDefault\(\);\s*setOpen\(true\);/,
    );
    assert.match(shop, /Enlarge/);
    assert.match(viewer, /role="dialog"/);
    assert.match(viewer, /aria-modal="true"/);
    assert.match(viewer, /Escape/);

    assert.match(ownerList, /ProductArt/);
    assert.equal(ownerList.includes("ShopProductPhoto"), false);
  });
});
