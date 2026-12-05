"use client";

import { useState } from "react";
import { clientPhotoProblem } from "@/lib/product-media";

export function PhotoDropzone({
  previewUrl,
  alt,
  onFile,
  onRemove,
  error,
}: {
  previewUrl: string;
  alt: string;
  onFile: (file: File) => void;
  onRemove: () => void;
  error: string;
}) {
  const [dragOver, setDragOver] = useState(false);
  const [localError, setLocalError] = useState("");
  const message = localError || error;

  function take(file: File | undefined) {
    if (!file) return;
    const problem = clientPhotoProblem(file);
    if (problem) {
      setLocalError(problem);
      return;
    }
    setLocalError("");
    onFile(file);
  }

  return (
    <div className="grid gap-3">
      <div
        data-photo-drop
        onDragEnter={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          take(event.dataTransfer.files?.[0]);
        }}
        className={
          dragOver
            ? "rounded-2xl ring-2 ring-[var(--brand)] ring-offset-2"
            : ""
        }
      >
        {previewUrl ? (
          <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-[var(--line)] bg-[#e4ded0]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt={alt}
              data-photo-preview
              className="absolute inset-0 h-full w-full object-contain"
            />
          </div>
        ) : (
          <label className="flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[var(--line)] bg-white/70 px-6 text-center">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              className="sr-only"
              data-photo-input
              onChange={(event) => {
                take(event.target.files?.[0]);
                event.currentTarget.value = "";
              }}
            />
            <span className="font-display text-2xl text-[var(--brand)]">
              Add a photo
            </span>
            <span className="max-w-sm text-sm text-[var(--muted)]">
              Drag a photo here, or tap to choose from your photos or camera.
            </span>
            <span className="text-xs text-[var(--muted)]">
              JPEG, PNG, or WebP. Up to 5 MB. Optional.
            </span>
          </label>
        )}
      </div>
      {previewUrl ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="btn-secondary w-full cursor-pointer sm:w-auto">
            Replace photo
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              className="sr-only"
              data-photo-replace
              onChange={(event) => {
                take(event.target.files?.[0]);
                event.currentTarget.value = "";
              }}
            />
          </label>
          <button
            type="button"
            className="btn-secondary w-full sm:w-auto"
            data-photo-remove
            onClick={() => {
              setLocalError("");
              onRemove();
            }}
          >
            Remove photo
          </button>
        </div>
      ) : null}
      {message ? (
        <p className="text-sm text-rose-700" role="alert">
          {message}
        </p>
      ) : null}
    </div>
  );
}
