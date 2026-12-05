import { productTone } from "@/lib/product-art";

export function ProductArt({
  tone,
  imageUrl,
  name,
  className = "",
}: {
  tone: string;
  imageUrl?: string;
  name: string;
  className?: string;
}) {
  if (imageUrl) {
    return (
      <div className={`relative h-full w-full overflow-hidden bg-[#e4ded0] ${className}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageUrl}
          alt={name}
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-contain"
        />
      </div>
    );
  }

  const colors = productTone(tone);
  return (
    <div
      className={`relative flex h-full w-full items-end overflow-hidden p-4 ${className}`}
      style={{
        background: `radial-gradient(circle at 20% 20%, rgba(255,255,255,0.18), transparent 45%), linear-gradient(145deg, ${colors.from}, ${colors.to})`,
      }}
      role="img"
      aria-label={name}
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-30"
        style={{
          backgroundImage:
            "repeating-linear-gradient(120deg, rgba(255,255,255,0.08) 0 12px, transparent 12px 24px)",
        }}
      />
      <div className="relative z-10">
        <p className="font-display text-3xl leading-none text-white/95">
          {colors.mark}
        </p>
        <p className="mt-1 text-xs uppercase tracking-[0.18em] text-white/70">
          Market staple
        </p>
      </div>
    </div>
  );
}
