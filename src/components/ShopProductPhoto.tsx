"use client";

import { useState } from "react";
import { ProductArt } from "@/components/ProductArt";
import { ProductPhotoViewer } from "@/components/ProductPhotoViewer";

export function ShopProductPhoto({
  tone,
  imageUrl,
  name,
}: {
  tone: string;
  imageUrl?: string;
  name: string;
}) {
  const [open, setOpen] = useState(false);

  if (!imageUrl) {
    return (
      <div className="absolute inset-0">
        <ProductArt tone={tone} name={name} />
      </div>
    );
  }

  function openFromClick(event: React.MouseEvent<HTMLDivElement>) {
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const fromKeyboard = event.detail === 0;
    const fromChip =
      event.target instanceof Element &&
      Boolean(event.target.closest("[data-enlarge-photo]"));
    if (coarse || fromKeyboard || fromChip || event.detail >= 2) {
      event.preventDefault();
      setOpen(true);
    }
  }

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        aria-label={`Enlarge photo of ${name}`}
        aria-haspopup="dialog"
        title="Click Enlarge, or double-click the photo"
        data-shop-photo
        onClick={openFromClick}
        onDoubleClick={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className="absolute inset-0 cursor-zoom-in touch-manipulation focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)]"
      >
        <div className="h-full w-full">
          <ProductArt tone={tone} imageUrl={imageUrl} name={name} />
        </div>
        <span
          data-enlarge-photo
          className="absolute bottom-2 right-2 z-10 inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full bg-[#1c241c] px-2.5 py-1 text-xs font-semibold text-[#f7f2e9] shadow-sm ring-1 ring-white/80"
        >
          <EnlargeIcon />
          Enlarge
        </span>
      </div>
      {open ? (
        <ProductPhotoViewer src={imageUrl} alt={name} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

function EnlargeIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
    </svg>
  );
}
