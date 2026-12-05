"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PhotoDropzone } from "@/components/PhotoDropzone";
import { productPhotoSrc } from "@/lib/product-art";
import {
  DESCRIPTION_MAX,
  DESCRIPTION_TOO_LONG,
  clampDescription,
  descriptionLength,
} from "@/lib/product-media";
import type { Product } from "@/lib/types";

type PhotoDraft =
  | { kind: "keep" }
  | { kind: "file"; file: File; previewUrl: string }
  | { kind: "remove" };

export function ProductForm({ product }: { product?: Product }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [productId, setProductId] = useState(product?.id);
  const [description, setDescription] = useState(product?.description ?? "");
  const [draft, setDraft] = useState<PhotoDraft>({ kind: "keep" });
  const blobUrl = useRef("");

  const existingSrc = product ? productPhotoSrc(product) : "";
  const previewUrl =
    draft.kind === "file"
      ? draft.previewUrl
      : draft.kind === "remove"
        ? ""
        : existingSrc;
  const over = descriptionLength(description) > DESCRIPTION_MAX;
  const alt = product?.name || "Product photo";

  function chooseFile(file: File) {
    setPhotoError("");
    if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
    const url = URL.createObjectURL(file);
    blobUrl.current = url;
    setDraft({ kind: "file", file, previewUrl: url });
  }

  function removePhoto() {
    setPhotoError("");
    if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
    blobUrl.current = "";
    setDraft({ kind: "remove" });
  }

  function onDescription(value: string) {
    const nextLen = descriptionLength(value);
    const prevLen = descriptionLength(description);
    if (prevLen <= DESCRIPTION_MAX && nextLen > DESCRIPTION_MAX) {
      setDescription(clampDescription(value));
      return;
    }
    if (nextLen <= DESCRIPTION_MAX || nextLen < prevLen) {
      setDescription(value);
    }
  }

  async function onSubmit(formData: FormData) {
    setError("");
    setPhotoError("");
    if (descriptionLength(description.trim()) > DESCRIPTION_MAX) {
      setError(DESCRIPTION_TOO_LONG);
      return;
    }

    const payload = {
      id: productId,
      name: String(formData.get("name") || ""),
      description,
      price: String(formData.get("price") || ""),
      category: String(formData.get("category") || ""),
      imageTone: String(formData.get("imageTone") || "palm"),
      stock: Number(formData.get("stock") || 20),
      active: formData.get("active") === "on",
    };

    setSaving(true);
    try {
      const res = await fetch("/api/store/products", {
        method: productId ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as
        | { error?: string; id?: number }
        | null;
      if (!res.ok) {
        setError(data?.error || "Could not save product");
        return;
      }

      const savedId = productId ?? data?.id;
      if (!savedId) {
        setError("Could not save product");
        return;
      }
      setProductId(savedId);

      if (draft.kind === "file") {
        const body = new FormData();
        body.set("photo", draft.file);
        const uploaded = await fetch(`/api/products/${savedId}/photo`, {
          method: "POST",
          body,
        });
        const uploadedData = (await uploaded.json().catch(() => null)) as
          | { error?: string }
          | null;
        if (!uploaded.ok) {
          setPhotoError(uploadedData?.error || "Could not save the photo");
          if (!product) {
            window.history.replaceState(
              null,
              "",
              `/store/products/${savedId}/edit`,
            );
          }
          return;
        }
      } else if (draft.kind === "remove" && existingSrc) {
        const removed = await fetch(`/api/products/${savedId}/photo`, {
          method: "DELETE",
        });
        const removedData = (await removed.json().catch(() => null)) as
          | { error?: string }
          | null;
        if (!removed.ok) {
          setPhotoError(removedData?.error || "Could not remove the photo");
          return;
        }
      }

      startTransition(() => router.push("/store/products"));
    } catch {
      setError("Could not save product");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form action={onSubmit} className="panel grid gap-4 sm:grid-cols-2">
      <label className="field sm:col-span-2">
        <span>Name</span>
        <input name="name" required defaultValue={product?.name} />
      </label>
      <div className="grid gap-2 sm:col-span-2">
        <p className="text-sm text-[var(--muted)]">Photo</p>
        <PhotoDropzone
          previewUrl={previewUrl}
          alt={alt}
          error={photoError}
          onFile={chooseFile}
          onRemove={removePhoto}
        />
      </div>
      <label className="field sm:col-span-2">
        <span className="flex items-center justify-between gap-3">
          <span>Description</span>
          <span
            id="description-count"
            className={over ? "text-rose-700" : "text-[var(--muted)]"}
          >
            {descriptionLength(description)}/{DESCRIPTION_MAX}
          </span>
        </span>
        <textarea
          name="description"
          rows={3}
          value={description}
          aria-describedby="description-count"
          onChange={(event) => onDescription(event.target.value)}
        />
        <span className="text-xs">
          Optional. Plain text only, shown on the shop.
          {over ? " Shorten it to 280 characters to save." : ""}
        </span>
      </label>
      <label className="field">
        <span>Price (USD)</span>
        <input
          name="price"
          type="number"
          step="0.01"
          min="0"
          required
          defaultValue={
            product ? (product.price_cents / 100).toFixed(2) : "9.99"
          }
        />
      </label>
      <label className="field">
        <span>Stock</span>
        <input
          name="stock"
          type="number"
          inputMode="numeric"
          min="0"
          step="1"
          defaultValue={product?.stock ?? 20}
        />
      </label>
      <label className="field">
        <span>Category</span>
        <input
          name="category"
          defaultValue={product?.category ?? "Grocery"}
          required
        />
      </label>
      <label className="field">
        <span>Image tone</span>
        <select name="imageTone" defaultValue={product?.image_tone ?? "palm"}>
          {[
            "palm",
            "seed",
            "plantain",
            "fufu",
            "spice",
            "fish",
            "rice",
            "shito",
            "leaf",
            "drink",
            "snack",
            "crayfish",
          ].map((tone) => (
            <option key={tone} value={tone}>
              {tone}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm text-[var(--ink)] sm:col-span-2">
        <input
          type="checkbox"
          name="active"
          defaultChecked={product?.active ?? true}
        />
        Active on the shop floor
      </label>
      {error ? (
        <p className="text-sm text-rose-700 sm:col-span-2" role="alert">
          {error}
        </p>
      ) : null}
      <div className="sm:col-span-2">
        <button
          type="submit"
          disabled={saving || pending}
          className="btn-primary"
        >
          {saving || pending ? "Saving…" : product ? "Save changes" : "Add product"}
        </button>
      </div>
    </form>
  );
}
