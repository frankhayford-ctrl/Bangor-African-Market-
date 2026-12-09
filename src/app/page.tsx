import Link from "next/link";
import { AddToCartButton, OutOfStockLabel } from "@/components/AddToCartButton";
import { ShopProductPhoto } from "@/components/ShopProductPhoto";
import { getCurrentProfile } from "@/lib/auth";
import { money } from "@/lib/format";
import { productPhotoSrc } from "@/lib/product-art";
import { selectProductRows } from "@/lib/product-media";
import { sql } from "@/lib/db";
import type { Product, Store } from "@/lib/types";

export default async function HomePage() {
  const { profile } = await getCurrentProfile();
  const storeRows = await sql<Store>("select * from store where id = 1");
  const store = storeRows[0];
  const products = await sql<Product>(
    selectProductRows("where p.active = true order by p.category, p.name"),
  );
  const categories = [...new Set(products.map((p) => p.category))];

  return (
    <div className="space-y-14">
      <section className="relative overflow-hidden rounded-[2rem] border border-[var(--line)] bg-[var(--brand-deep)] text-[#f7f2e9] shadow-[0_30px_80px_rgba(11,52,37,0.28)]">
        <div className="hero-grid absolute inset-0 opacity-40" />
        <div className="absolute -right-10 top-8 h-56 w-56 rounded-full bg-[rgba(217,119,6,0.28)] blur-3xl animate-drift" />
        <div className="absolute bottom-0 left-1/3 h-40 w-40 rounded-full bg-[rgba(255,255,255,0.08)] blur-2xl" />
        <div className="relative grid min-h-[78vh] items-end gap-8 px-6 py-10 sm:px-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:py-16">
          <div className="animate-rise max-w-xl">
            <p className="font-display text-4xl leading-[0.95] sm:text-6xl lg:text-7xl">
              Bangor African Market
            </p>
            <p className="mt-5 max-w-md text-base text-[#d7e6dc] sm:text-lg">
              {store?.tagline ||
                "West African groceries for pickup or delivery across Bangor."}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#market" className="btn-primary !bg-[var(--accent)] !text-white hover:!bg-[var(--accent-deep)]">
                Shop the market
              </a>
              <Link href="/orders" className="btn-secondary !border-white/20 !bg-white/10 !text-[#f7f2e9]">
                Track an order
              </Link>
            </div>
          </div>
          <div className="animate-rise-delay relative hidden min-h-[320px] overflow-hidden rounded-[1.5rem] border border-white/10 bg-[linear-gradient(160deg,#1b6b45,#0d3b28)] lg:block">
            <div
              className="absolute inset-0 opacity-40"
              style={{
                backgroundImage:
                  "radial-gradient(circle at 30% 20%, rgba(255,255,255,0.25), transparent 35%), repeating-linear-gradient(135deg, rgba(255,255,255,0.08) 0 10px, transparent 10px 20px)",
              }}
            />
            <div className="absolute inset-x-0 bottom-0 p-6">
              <p className="text-xs uppercase tracking-[0.22em] text-white/70">
                Today on the shelf
              </p>
              <p className="mt-2 font-display text-4xl">Palm oil, egusi, plantains</p>
              <p className="mt-2 max-w-sm text-sm text-white/75">
                Stocked for weeknight stews, Sunday jollof, and everything in between.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="market" className="space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-3xl text-[var(--brand)] sm:text-4xl">
              The market
            </h2>
            <p className="mt-1 text-[var(--muted)]">
              Browse staples, add to cart, then choose pickup or delivery.
            </p>
          </div>
          {!profile ? (
            <p className="text-sm text-[var(--muted)]">
              <Link href="/sign-in" className="font-semibold text-[var(--brand)] hover:underline">
                Sign in
              </Link>{" "}
              to place an order. You can browse without an account.
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2">
          {categories.map((category) => (
            <a
              key={category}
              href={`#cat-${category.replace(/\s+/g, "-").toLowerCase()}`}
              className="rounded-full border border-[var(--line)] bg-white/70 px-3 py-1 text-xs text-[var(--muted)] hover:border-[var(--brand)] hover:text-[var(--brand)]"
            >
              {category}
            </a>
          ))}
        </div>

        <div className="space-y-10">
          {categories.map((category) => (
            <div
              key={category}
              id={`cat-${category.replace(/\s+/g, "-").toLowerCase()}`}
              className="space-y-4"
            >
              <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">
                {category}
              </h3>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {products
                  .filter((p) => p.category === category)
                  .map((product) => (
                    <article
                      key={product.id}
                      className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[color:rgba(255,250,241,0.9)] shadow-[0_16px_40px_rgba(28,36,28,0.04)] transition hover:-translate-y-0.5 hover:shadow-[0_22px_50px_rgba(28,36,28,0.08)]"
                    >
                      <div className="relative aspect-[4/3] overflow-hidden">
                        <ShopProductPhoto
                          tone={product.image_tone}
                          imageUrl={productPhotoSrc(product)}
                          name={product.name}
                        />
                      </div>
                      <div className="space-y-3 p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <Link
                              href={`/products/${product.id}`}
                              className="font-display text-xl text-[var(--brand)] hover:underline"
                            >
                              {product.name}
                            </Link>
                            {product.description ? (
                              <p className="mt-1 line-clamp-2 break-words text-sm text-[var(--muted)]">
                                {product.description}
                              </p>
                            ) : null}
                            {product.stock <= 0 ? (
                              <div className="mt-2">
                                <OutOfStockLabel />
                              </div>
                            ) : null}
                          </div>
                          <p className="shrink-0 text-sm font-semibold text-[var(--ink)]">
                            {money(product.price_cents)}
                          </p>
                        </div>
                        {product.stock <= 0 ? (
                          <button type="button" disabled className="btn-primary">
                            Out of stock
                          </button>
                        ) : profile ? (
                          <AddToCartButton
                            productId={product.id}
                            available={product.stock}
                          />
                        ) : (
                          <Link
                            href="/sign-in?next=/"
                            className="text-sm font-semibold text-[var(--brand)] hover:underline"
                          >
                            Sign in to add items
                          </Link>
                        )}
                      </div>
                    </article>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
