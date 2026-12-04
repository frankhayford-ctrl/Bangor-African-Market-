type QueryFn = <T = Record<string, unknown>>(
  text: string,
  params?: unknown[],
) => Promise<T[]>;

const PRODUCTS = [
  {
    name: "Red Palm Oil",
    description: "Unrefined Ghanaian red palm oil — rich color for stews and jollof.",
    price_cents: 1299,
    category: "Oils & Condiments",
    image_tone: "palm",
  },
  {
    name: "Egusi Seeds",
    description: "Ground melon seeds for classic West African egusi soup.",
    price_cents: 899,
    category: "Pantry",
    image_tone: "seed",
  },
  {
    name: "Plantains (bunch)",
    description: "Ripe yellow plantains ready for frying or boiling.",
    price_cents: 499,
    category: "Produce",
    image_tone: "plantain",
  },
  {
    name: "Fufu Flour",
    description: "Plantain fufu mix — smooth texture, quick prep.",
    price_cents: 749,
    category: "Flours & Grains",
    image_tone: "fufu",
  },
  {
    name: "Suya Spice",
    description: "Smoky peanut-chili rub for grilled meats and tofu.",
    price_cents: 599,
    category: "Spices",
    image_tone: "spice",
  },
  {
    name: "Dried Stockfish",
    description: "Premium dried stockfish for pepper soup and stews.",
    price_cents: 1899,
    category: "Proteins",
    image_tone: "fish",
  },
  {
    name: "Jollof Rice Mix",
    description: "Seasoned rice blend for festive one-pot jollof.",
    price_cents: 699,
    category: "Flours & Grains",
    image_tone: "rice",
  },
  {
    name: "Shito Sauce",
    description: "Ghanaian black pepper sauce — bold heat for everything.",
    price_cents: 999,
    category: "Oils & Condiments",
    image_tone: "shito",
  },
  {
    name: "Cassava Leaves",
    description: "Frozen pounded cassava leaves for Sierra Leone-style stews.",
    price_cents: 849,
    category: "Produce",
    image_tone: "leaf",
  },
  {
    name: "Palm Wine Drink",
    description: "Lightly fermented palm drink, chilled and ready to share.",
    price_cents: 549,
    category: "Drinks",
    image_tone: "drink",
  },
  {
    name: "Chin Chin",
    description: "Crunchy fried dough snack — lightly sweet and nutty.",
    price_cents: 449,
    category: "Snacks",
    image_tone: "snack",
    stock: 0,
  },
  {
    name: "Ground Crayfish",
    description: "Sun-dried crayfish powder for depth in soups and sauces.",
    price_cents: 799,
    category: "Spices",
    image_tone: "crayfish",
  },
] as const;

export async function seedIfEmpty(run: QueryFn): Promise<void> {
  const existing = await run<{ count: string }>(
    "select count(*)::text as count from products",
  );
  if (Number(existing[0]?.count ?? 0) > 0) return;

  await run(
    `insert into store (
      id, name, tagline, address, city, state, phone, cashapp_tag, zelle_info, approved, delivery_fee_cents
    ) values (
      1, $1, $2, $3, $4, $5, $6, $7, $8, true, 499
    )
    on conflict (id) do nothing`,
    [
      "Bangor African Market",
      "West African groceries for the Bangor community",
      "123 Main Street",
      "Bangor",
      "ME",
      "(207) 555-0142",
      "$BangorAfricanMarket",
      "bangormarket@email.com",
    ],
  );

  for (const product of PRODUCTS) {
    const stock = "stock" in product ? product.stock : 40;
    await run(
      `insert into products (name, description, price_cents, category, image_tone, active, stock)
       values ($1, $2, $3, $4, $5, true, $6)`,
      [
        product.name,
        product.description,
        product.price_cents,
        product.category,
        product.image_tone,
        stock,
      ],
    );
  }
}
