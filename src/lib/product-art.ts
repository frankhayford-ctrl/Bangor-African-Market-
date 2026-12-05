const TONES: Record<string, { from: string; to: string; mark: string }> = {
  palm: { from: "#1f6b45", to: "#0d3b28", mark: "Palm" },
  seed: { from: "#8a6a2f", to: "#5c4218", mark: "Egusi" },
  plantain: { from: "#d4a017", to: "#9a6b00", mark: "Plantain" },
  fufu: { from: "#c4a574", to: "#8d6e3f", mark: "Fufu" },
  spice: { from: "#b84a1b", to: "#7a2a0d", mark: "Suya" },
  fish: { from: "#3d6e8c", to: "#1f4056", mark: "Fish" },
  rice: { from: "#c45c3a", to: "#8a2f18", mark: "Jollof" },
  shito: { from: "#2b2118", to: "#120e0a", mark: "Shito" },
  leaf: { from: "#3f7a3a", to: "#1f451c", mark: "Leaf" },
  drink: { from: "#6b8f3a", to: "#3f5a1c", mark: "Drink" },
  snack: { from: "#c98a3a", to: "#8a5414", mark: "Chin" },
  crayfish: { from: "#a85a3a", to: "#6d3018", mark: "Cray" },
};

export function productTone(tone: string) {
  return TONES[tone] ?? { from: "#1f6b45", to: "#0d3b28", mark: "Market" };
}

/** Uploaded photo when there is one, otherwise a photo link already saved on the product. */
export function productPhotoSrc(product: {
  id: number;
  has_photo?: boolean;
  image_url?: string | null;
  updated_at?: string | Date | null;
}): string {
  if (product.has_photo === true) {
    const version =
      product.updated_at instanceof Date
        ? product.updated_at.toISOString()
        : typeof product.updated_at === "string" && product.updated_at
          ? product.updated_at
          : "1";
    return `/api/products/${product.id}/photo?v=${encodeURIComponent(version)}`;
  }
  return (product.image_url ?? "").trim();
}
