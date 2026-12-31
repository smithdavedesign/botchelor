import { requestJson, type ApiResult } from "@/app/request";
import type { Words } from "@/lib/i18n/words";

/**
 * Asks for Stripe's link: a pack's (POST /api/checkout) or a plan's (POST /api/plans/checkout). A visitor's purchase is
 * made only for a session the request carried (lib/guest-checkout.ts), so a browser with none yet is given one and told
 * so (409 session_started): the same press again carries it. A second such answer means the browser isn't keeping
 * cookies, and its words say that.
 */
export async function startCheckout(path: "/api/checkout" | "/api/plans/checkout", body: Record<string, string | boolean>, reader?: Words): Promise<ApiResult> {
  const ask = () => requestJson(path, body, "POST", reader ? { reader } : {});
  const first = await ask();

  return first.status === 409 && first.data.error === "session_started" ? ask() : first;
}
