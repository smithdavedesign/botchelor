import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as packsWebhook } from "@/app/api/webhooks/stripe/route";
import { POST as plansWebhook } from "@/app/api/webhooks/stripe-plans/route";
import { POST as operatorWebhook } from "@/app/api/webhooks/stripe-operator/route";
import { BASE_URL, FAKE_WEBHOOK_SECRET } from "./helpers";

/**
 * What the live smoke check (scripts/smoke-live.mjs) relies on: an unsigned body, well-formed or not, is answered 400
 * invalid_signature before anything is parsed or the database is opened, so 500 from these routes means only that the
 * secret isn't set (or the route threw), and 404 that the sale is off. No database here: none is needed to refuse.
 */
const ROUTES = [
  { name: "packs", path: "/api/webhooks/stripe", POST: packsWebhook, secret: "STRIPE_WEBHOOK_SECRET", on: {} as Record<string, string>, canBeOff: false },
  { name: "plans", path: "/api/webhooks/stripe-plans", POST: plansWebhook, secret: "STRIPE_PLANS_WEBHOOK_SECRET", on: { COMPANION_PLAN_LINK: "https://buy.stripe.com/aB3cD4eF5gH6" }, canBeOff: true },
  { name: "operator pass", path: "/api/webhooks/stripe-operator", POST: operatorWebhook, secret: "OPERATOR_PASS_WEBHOOK_SECRET", on: { OPERATOR_PASS_ENABLED: "1" }, canBeOff: true },
];

const unsigned = (path: string, body: string, headers: Record<string, string> = {}) =>
  new Request(BASE_URL + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body });

afterEach(() => vi.unstubAllEnvs());

describe("the Stripe webhooks answer an unsigned body", () => {
  for (const r of ROUTES) {
    const turnOn = (withSecret: boolean) => {
      for (const [k, v] of Object.entries(r.on)) vi.stubEnv(k, v);
      vi.stubEnv(r.secret, withSecret ? FAKE_WEBHOOK_SECRET : "");
    };

    it(`${r.name}: 400 invalid_signature with the secret set, for {}, a malformed body, an empty one or a garbage header`, async () => {
      turnOn(true);
      for (const [body, headers] of [["{}", {}], ["not json {", {}], ["", {}], ["{}", { "stripe-signature": "t=1,v1=zz" }]] as const) {
        const res = await r.POST(unsigned(r.path, body, headers));
        expect(res.status, `${body} ${JSON.stringify(headers)}`).toBe(400);
        expect((await res.json()).error).toBe("invalid_signature");
      }
    });

    it(`${r.name}: 500 webhook_not_configured only when the secret is missing`, async () => {
      turnOn(false);
      const res = await r.POST(unsigned(r.path, "{}"));
      expect(res.status).toBe(500);
      expect((await res.json()).error).toBe("webhook_not_configured");
    });

    if (r.canBeOff) {
      it(`${r.name}: 404 not_found while the sale is off, secret or not`, async () => {
        for (const k of Object.keys(r.on)) vi.stubEnv(k, "");
        vi.stubEnv(r.secret, FAKE_WEBHOOK_SECRET);
        const res = await r.POST(unsigned(r.path, "{}"));
        expect(res.status).toBe(404);
        expect((await res.json()).error).toBe("not_found");
      });
    }
  }
});
