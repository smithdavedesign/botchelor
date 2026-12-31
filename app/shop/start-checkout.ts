import { requestJson, type ApiResult } from "@/app/request";
import type { Words } from "@/lib/i18n/words";

/**
 * Asks for a pack's Stripe link (POST /api/checkout). A visitor's order is made only for a session the request carried
 * (lib/guest-checkout.ts), so a browser with none yet is given one and told so (409 session_started): the same press
 * again carries it. A second such answer means the browser isn't keeping cookies, and its words say that.
 */
export async function startCheckout(body: { sku: string; attest: boolean }, reader?: Words): Promise<ApiResult> {
  const ask = () => requestJson("/api/checkout", body, "POST", reader ? { reader } : {});
  const first = await ask();

  return first.status === 409 && first.data.error === "session_started" ? ask() : first;
}
