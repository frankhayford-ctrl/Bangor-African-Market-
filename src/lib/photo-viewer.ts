/** Zoom and pan math for the shopper photo viewer. No DOM here. */

export const MIN_PHOTO_ZOOM = 1;
export const MAX_PHOTO_ZOOM = 4;
export const PHOTO_ZOOM_STEP = 1.25;

export type PhotoPan = { x: number; y: number };
export type PhotoFrame = { width: number; height: number };

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clampPhotoZoom(value: number): number {
  if (!Number.isFinite(value)) return MIN_PHOTO_ZOOM;
  return clamp(value, MIN_PHOTO_ZOOM, MAX_PHOTO_ZOOM);
}

export function nextPhotoZoom(current: number, direction: "in" | "out"): number {
  const factor = direction === "in" ? PHOTO_ZOOM_STEP : 1 / PHOTO_ZOOM_STEP;
  return clampPhotoZoom(current * factor);
}

/**
 * Wheel / trackpad. A typical mouse notch is about 100 units.
 * Negative deltaY zooms in, matching scrolling up toward the photo.
 */
export function zoomFromWheel(current: number, deltaY: number): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return clampPhotoZoom(current);
  const steps = clamp(-deltaY / 100, -4, 4);
  return clampPhotoZoom(current * Math.pow(PHOTO_ZOOM_STEP, steps));
}

/** Pinch: scale the zoom that was current when the two fingers landed. */
export function zoomFromPinch(
  startZoom: number,
  startDistance: number,
  distance: number,
): number {
  if (!(startDistance > 0) || !(distance > 0)) return clampPhotoZoom(startZoom);
  return clampPhotoZoom(startZoom * (distance / startDistance));
}

/**
 * Keep the photo from sliding entirely out of the frame.
 * At 1x the photo is centered and pan is cleared.
 */
export function panForZoom(pan: PhotoPan, zoom: number, frame: PhotoFrame): PhotoPan {
  if (!(zoom > MIN_PHOTO_ZOOM) || frame.width <= 0 || frame.height <= 0) {
    return { x: 0, y: 0 };
  }
  const maxX = ((zoom - 1) * frame.width) / 2;
  const maxY = ((zoom - 1) * frame.height) / 2;
  return {
    x: clamp(pan.x, -maxX, maxX),
    y: clamp(pan.y, -maxY, maxY),
  };
}
