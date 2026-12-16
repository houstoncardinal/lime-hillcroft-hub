import { createFileRoute, notFound } from "@tanstack/react-router";

import { findLeaseDevice } from "@/components/lease/catalog";
import { leaseDeviceHead } from "@/components/lease/heads";
import { LeaseDevicePage } from "@/components/lease/lease-pages";
import { SHOP_ENABLED } from "@/components/site/features";
import { getShopHandles } from "@/shop/storefront";

// Lease-to-own device page: prices from the owner's sheet. Its "Pay in 4 with Affirm" buttons
// link to the Shopify product only when the store really sells it (shopHandles).
export const Route = createFileRoute("/es/arrendamiento-equipos/$id")({
  loader: async ({ params }) => {
    if (!findLeaseDevice(params.id)) throw notFound();
    return { id: params.id, shopHandles: SHOP_ENABLED ? await getShopHandles() : [] };
  },
  head: ({ loaderData }) =>
    leaseDeviceHead("es", loaderData ? findLeaseDevice(loaderData.id) : undefined),
  component: Device,
});

function Device() {
  const { id, shopHandles } = Route.useLoaderData();
  const device = findLeaseDevice(id);
  return device ? <LeaseDevicePage device={device} lang="es" shopHandles={shopHandles} /> : null;
}
