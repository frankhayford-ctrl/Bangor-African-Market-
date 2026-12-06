"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  MAX_PHOTO_ZOOM,
  MIN_PHOTO_ZOOM,
  nextPhotoZoom,
  panForZoom,
  zoomFromPinch,
  zoomFromWheel,
  type PhotoPan,
} from "@/lib/photo-viewer";

const controlClass =
  "inline-flex h-11 w-11 items-center justify-center rounded-full bg-white text-xl font-semibold leading-none text-[var(--ink)] shadow disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

export function ProductPhotoViewer({
  src,
  alt,
  onClose,
}: {
  src: string;
  alt: string;
  onClose: () => void;
}) {
  const titleId = useId();
  const hintId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const zoomRef = useRef(1);
  const panRef = useRef<PhotoPan>({ x: 0, y: 0 });
  const onCloseRef = useRef(onClose);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(
    null,
  );
  const movedRef = useRef(false);
  const openedAtRef = useRef(0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<PhotoPan>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const readFrame = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return { width: 0, height: 0 };
    const rect = stage.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  }, []);

  const applyZoom = useCallback(
    (next: number) => {
      const clamped = Math.min(MAX_PHOTO_ZOOM, Math.max(MIN_PHOTO_ZOOM, next));
      const nextPan = panForZoom(panRef.current, clamped, readFrame());
      zoomRef.current = clamped;
      panRef.current = nextPan;
      setZoom(clamped);
      setPan(nextPan);
    },
    [readFrame],
  );

  const applyPan = useCallback(
    (next: PhotoPan) => {
      const clamped = panForZoom(next, zoomRef.current, readFrame());
      panRef.current = clamped;
      setPan(clamped);
    },
    [readFrame],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    const stage = stageRef.current;
    if (!dialog || !stage) return;

    openedAtRef.current = performance.now();
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    function focusable() {
      return [
        ...dialog!.querySelectorAll<HTMLElement>("button:not([disabled])"),
      ];
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        applyZoom(nextPhotoZoom(zoomRef.current, "in"));
        return;
      }
      if (event.key === "-" || event.key === "_") {
        event.preventDefault();
        applyZoom(nextPhotoZoom(zoomRef.current, "out"));
        return;
      }
      if (
        event.key === "ArrowLeft" ||
        event.key === "ArrowRight" ||
        event.key === "ArrowUp" ||
        event.key === "ArrowDown"
      ) {
        if (zoomRef.current > 1) {
          event.preventDefault();
          const step = event.shiftKey ? 80 : 48;
          applyPan({
            x:
              panRef.current.x +
              (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0),
            y:
              panRef.current.y +
              (event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0),
          });
        }
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (items.length === 0) {
        event.preventDefault();
        dialog!.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && dialog!.contains(active);
      if (event.shiftKey && (!inside || active === first)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (!inside || active === last)) {
        event.preventDefault();
        first.focus();
      }
    }

    function onWheel(event: WheelEvent) {
      event.preventDefault();
      applyZoom(zoomFromWheel(zoomRef.current, event.deltaY));
    }

    document.addEventListener("keydown", onKeyDown);
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      stage.removeEventListener("wheel", onWheel);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, [applyPan, applyZoom]);

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    movedRef.current = false;
    if (pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      pinchRef.current = {
        distance: Math.hypot(a.x - b.x, a.y - b.y),
        zoom: zoomRef.current,
      };
      dragRef.current = null;
      setDragging(false);
      return;
    }
    if (zoomRef.current > 1) {
      dragRef.current = {
        x: event.clientX,
        y: event.clientY,
        panX: panRef.current.x,
        panY: panRef.current.y,
      };
      setDragging(true);
    }
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size >= 2 && pinchRef.current) {
      const [a, b] = [...pointers.current.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (Math.abs(distance - pinchRef.current.distance) > 2) movedRef.current = true;
      applyZoom(zoomFromPinch(pinchRef.current.zoom, pinchRef.current.distance, distance));
      return;
    }
    if (!dragRef.current || zoomRef.current <= 1) return;
    const dx = event.clientX - dragRef.current.x;
    const dy = event.clientY - dragRef.current.y;
    if (Math.hypot(dx, dy) > 3) movedRef.current = true;
    applyPan({ x: dragRef.current.panX + dx, y: dragRef.current.panY + dy });
  }

  function endPointer(event: React.PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinchRef.current = null;
    if (pointers.current.size === 0) {
      dragRef.current = null;
      setDragging(false);
      return;
    }
    if (zoomRef.current > 1) {
      const remaining = [...pointers.current.values()][0];
      dragRef.current = {
        x: remaining.x,
        y: remaining.y,
        panX: panRef.current.x,
        panY: panRef.current.y,
      };
    }
  }

  function onStageClick(event: React.MouseEvent<HTMLDivElement>) {
    // A double-click's second click can land on the backdrop just after open.
    if (performance.now() - openedAtRef.current < 500) return;
    if (movedRef.current) {
      movedRef.current = false;
      return;
    }
    const target = event.target;
    if (target instanceof Element && target.closest("img")) return;
    onCloseRef.current();
  }

  const percent = Math.round(zoom * 100);

  return createPortal(
    <div className="fixed inset-0 z-[80] bg-[#161311]">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={hintId}
        tabIndex={-1}
        data-photo-viewer
        className="absolute inset-0 flex flex-col outline-none"
      >
        <h2 id={titleId} className="sr-only">
          Enlarged photo of {alt}
        </h2>
        <div className="flex shrink-0 items-center justify-end gap-2 px-3 py-3">
          <button
            type="button"
            className={controlClass}
            aria-label="Zoom out"
            disabled={zoom <= MIN_PHOTO_ZOOM + 0.001}
            onClick={() => applyZoom(nextPhotoZoom(zoom, "out"))}
          >
            −
          </button>
          <span
            className="min-w-14 text-center text-sm font-semibold text-white"
            aria-live="polite"
            data-zoom-percent={percent}
          >
            <span className="sr-only">Zoom </span>
            {percent}%
          </span>
          <button
            type="button"
            className={controlClass}
            aria-label="Zoom in"
            disabled={zoom >= MAX_PHOTO_ZOOM - 0.001}
            onClick={() => applyZoom(nextPhotoZoom(zoom, "in"))}
          >
            +
          </button>
          <button
            ref={closeRef}
            type="button"
            className={controlClass}
            aria-label="Close"
            onClick={() => onCloseRef.current()}
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <div
          ref={stageRef}
          className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-3 touch-none"
          style={{ cursor: zoom > 1 ? (dragging ? "grabbing" : "grab") : "default" }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
          onClick={onStageClick}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            draggable={false}
            className="max-h-full max-w-full select-none object-contain"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            }}
          />
        </div>
        <p id={hintId} className="shrink-0 px-4 pb-4 pt-2 text-center text-sm text-white/80">
          Use + and −, scroll, or pinch to zoom. Drag or press arrow keys to move.
          Escape closes.
        </p>
      </div>
    </div>,
    document.body,
  );
}
