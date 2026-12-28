import { writeFile } from "node:fs/promises";

const API_BASE = "https://api.printify.com/v1";
const STORE_URL = "https://the-north-herb.printify.me";
const token = process.env.PRINTIFY_API_TOKEN;

if (!token) {
  throw new Error("PRINTIFY_API_TOKEN is required");
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      "User-Agent": "TheNorthHerbSite/1.0"
    }
  });

  if (!response.ok) {
    throw new Error(`Printify request failed with HTTP ${response.status}`);
  }

  return response.json();
}

function normalizeSlug(value) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

const shopsResponse = await fetchJson(`${API_BASE}/shops.json`);
const shops = Array.isArray(shopsResponse) ? shopsResponse : shopsResponse.data;

if (!Array.isArray(shops) || shops.length === 0) {
  throw new Error("Printify returned no shops");
}

const requestedShopId = process.env.PRINTIFY_SHOP_ID;
const shop = requestedShopId
  ? shops.find((candidate) => String(candidate.id) === requestedShopId)
  : shops[0];

if (!shop) {
  throw new Error(`No Printify shop matches PRINTIFY_SHOP_ID=${requestedShopId}`);
}

const products = [];
const visitedPages = new Set();
let nextPage = new URL(`${API_BASE}/shops/${encodeURIComponent(shop.id)}/products.json`);
nextPage.searchParams.set("limit", "50");

while (nextPage) {
  if (nextPage.origin !== "https://api.printify.com" || visitedPages.has(nextPage.href)) {
    throw new Error("Printify returned an invalid or repeated pagination URL");
  }
  visitedPages.add(nextPage.href);

  const page = await fetchJson(nextPage);
  const pageProducts = Array.isArray(page) ? page : page.data;
  if (!Array.isArray(pageProducts)) {
    throw new Error("Printify returned an invalid products page");
  }

  for (const product of pageProducts) {
    if (product.visible !== true) continue;

    const prices = (product.variants || [])
      .filter((variant) => variant.is_enabled === true && Number.isFinite(variant.price))
      .map((variant) => variant.price);
    const image = (product.images || []).find((candidate) => candidate.is_default)?.src
      || product.images?.[0]?.src
      || null;

    products.push({
      id: product.id,
      title: product.title,
      slug: normalizeSlug(product.title),
      price: prices.length ? Math.min(...prices) / 100 : null,
      imageUrl: image,
      storeUrl: STORE_URL
    });
  }

  if (page.next_page_url) {
    nextPage = new URL(page.next_page_url);
  } else if (page.current_page < page.last_page) {
    nextPage.searchParams.set("page", String(page.current_page + 1));
  } else {
    nextPage = null;
  }
}

await writeFile(
  new URL("../shop-catalog.json", import.meta.url),
  `${JSON.stringify(products, null, 2)}\n`
);
console.log(`Wrote ${products.length} visible products from Printify shop ${shop.id}`);
