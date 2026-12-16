// Shopify Storefront API connection, shared by the shop's server functions and the product sitemap.
// Server-only: never import this from browser code.
//
// Set SHOPIFY_STOREFRONT_ACCESS_TOKEN wherever the site runs (Lovable, Netlify env, `.env.local`
// for `npm run dev`): the token's sales channel decides which products the site sees, and it has
// the full catalog. Without a token the site still works through Shopify's tokenless Storefront
// API, but that only sees products published to the Online Store channel. If Shopify rejects the
// token the request is retried tokenless, so a stale or mistyped token never takes the shop down.
//
// Optional env:
//   SHOPIFY_STORE_DOMAIN               defaults to the store below
//   SHOPIFY_STOREFRONT_ACCESS_TOKEN    Storefront API token: the private "shpat_…" one (preferred,
//                                      server-only) or the public one
//   SHOPIFY_API_VERSION                defaults below

export const DEFAULT_STORE_DOMAIN = "xpufrj-ed.myshopify.com";
export const DEFAULT_API_VERSION = "2026-10";

function env(name: string) {
  return (typeof process === "undefined" ? "" : (process.env[name] ?? "")).trim();
}

export function storefrontConfig() {
  return {
    domain:
      env("SHOPIFY_STORE_DOMAIN")
        .replace(/^https?:\/\//, "")
        .replace(/\/+$/, "") || DEFAULT_STORE_DOMAIN,
    token: env("SHOPIFY_STOREFRONT_ACCESS_TOKEN"),
    version: env("SHOPIFY_API_VERSION") || DEFAULT_API_VERSION,
  };
}

/** POST a Storefront GraphQL request; falls back to tokenless access if the token is refused. */
export async function storefrontRequest(body: string): Promise<Response> {
  const { domain, token, version } = storefrontConfig();
  const url = `https://${domain}/api/${version}/graphql.json`;
  // Private (server-side) tokens start with "shpat_" and use their own header.
  const tokenHeader = token.startsWith("shpat_")
    ? "Shopify-Storefront-Private-Token"
    : "X-Shopify-Storefront-Access-Token";
  const send = (withToken: boolean) =>
    fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(withToken ? { [tokenHeader]: token } : {}),
      },
      body,
    });
  if (!token) return send(false);
  const res = await send(true);
  if (res.status !== 401 && res.status !== 403) return res;
  console.error(`Shopify refused the Storefront token (${res.status}); retrying without it.`);
  return send(false);
}
