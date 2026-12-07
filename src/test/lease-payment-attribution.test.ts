import { describe, expect, it } from "vitest";

import { LEASE_COPY } from "@/components/lease/copy";
import { PAYMENT_ESTIMATE_NOTE } from "@/components/site/leasing-offer";

// Leasing partner's rule: every advertised lease payment amount names the company providing it.
describe("lease payment estimates name Acima", () => {
  it.each(["en", "es"] as const)("labels every payment amount with Acima (%s)", (lang) => {
    const t = LEASE_COPY[lang];
    for (const label of [t.estimated, t.paymentsFrom, t.estPayments, t.estWith, t.fine]) {
      expect(label).toContain("Acima");
    }
  });

  it("says the estimates are with Acima and that terms apply", () => {
    expect(PAYMENT_ESTIMATE_NOTE.en).toBe(
      "*Estimated payments are with Acima, one of our leasing providers. Terms and conditions apply.",
    );
    expect(PAYMENT_ESTIMATE_NOTE.es).toContain("con Acima");
  });
});
