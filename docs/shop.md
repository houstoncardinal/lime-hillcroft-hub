# Online shop (`/shop`, `/es/tienda`)

The shop is **on** and sells the store's real Shopify catalog:
[xpufrj-ed.myshopify.com](https://xpufrj-ed.myshopify.com) (connected from chat with the Lovable
Shopify integration — the token is not in this repository).

- **No setup needed:** the shop uses Shopify's tokenless Storefront API (products and carts) for
  the store above, so it works the same on Lovable, Netlify and `npm run dev`. All settings are
  optional server environment variables (`src/shop/shopify-config.ts`): `SHOPIFY_STORE_DOMAIN`
  (defaults to `xpufrj-ed.myshopify.com`), `SHOPIFY_STOREFRONT_ACCESS_TOKEN` (used when set, for
  higher rate limits; if Shopify rejects it the request is retried without it) and
  `SHOPIFY_API_VERSION` (defaults to `2026-10`).
- **Which products show depends on the sales channel.** Tokenless access only sees products
  published to the Online Store channel; a Storefront token sees the products published to its
  own channel. Lovable's token sees the full catalog (most phones are published only to that
  channel), so on Netlify and locally either set the same `SHOPIFY_STOREFRONT_ACCESS_TOKEN`
  (Netlify environment variables; `.env.local` for `npm run dev`) or also publish those products
  to the Online Store channel in Shopify.
- The lease-to-own "Pay in 4 with Affirm" buttons (`src/components/lease/shopify-links.ts`) only
  appear when the linked product is in the catalog the site can see, so they never lead to a 404.
- The `/admin` inventory sync uses the Admin API and still needs `SHOPIFY_ADMIN_ACCESS_TOKEN` on
  the server (see docs/admin.md).
- `SHOP_ENABLED` in `src/components/site/features.ts` switches the whole shop on or off (menu link,
  cart, home-page product row, `/shop` and `/es/tienda`). If it is ever set to `false`, run
  `npm run seo:sitemap` again and swap the shop lines in `public/llms.txt`, `public/llms-full.txt`
  and the Tidio files (`docs/tidio`) back to "temporarily unavailable".

## How it works

- `src/shop/storefront.ts` is the only place that talks to Shopify. It runs on the server, so the
  Storefront token never reaches the browser. Products are re-read every 15 seconds, and pages
  showing Shopify data (home, shop, lease-to-own) are edge-cached for only 10 seconds
  (`src/server.ts`), so changes in Shopify show on the site within about half a minute.
- `src/shop/cart.ts` keeps the cart in the browser **and** mirrors every change into a real Shopify
  cart (`cartCreate` / `cartLinesAdd` / `cartLinesUpdate` / `cartLinesRemove`), so checkout uses
  Shopify's own checkout URL — no hand-built links. When Shopify no longer knows the cart (order
  paid, or the cart expired), the local cart is cleared.
- `src/shop/preview-catalog.ts` is only used when Shopify can't be reached, so the shop never
  shows an empty page. Checkout then falls back to a "call to order" message and product structured
  data omits prices.

## Getting products to show up nicely

- **Categories** come from each product's *Product type* or tags: words like case, glass,
  AirPods/buds/headphones, speaker, watch, charger/cable, controller/gaming.
- Tag a product `featured` to show it on the home page, `new` for a "New" badge. A compare-at
  price shows a "Sale" badge.
- The first option (Color, Model…) becomes the picker on the product page.
- Product URLs use the Shopify handle: `/shop/<handle>` and `/es/tienda/<handle>`.
- Product descriptions should be plain sentences — the site shows the text, not HTML formatting.

The online cart is separate from in-store inventory in `/admin`; link them by giving products
the same SKU and using the dashboard's Shopify sync.
