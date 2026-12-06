import type { Metadata } from "next";
import { cookies } from "next/headers";
import Icon from "@/app/Icon";
import Link from "next/link";
import { redirect } from "next/navigation";
import WaitlistForm from "@/app/WaitlistForm";
import { accountEmail, configuredProcessors, priceLabel, PROCESSOR_INFO, subscriptionPrice } from "@/lib/adult/billing";
import { adTokensOn, tokenPacks } from "@/lib/adult/tokens";
import { canAfterDark } from "@/lib/adult/entitlement";
import { endedPass, type EndedPass } from "@/lib/adult/lapsed";
import { inviteSource, invitePath } from "@/lib/adult/bridge";
import { BETA_DAYS, getInvite } from "@/lib/adult/invites";
import { tokensWord } from "@/lib/adult/price-words";
import { includedPlan } from "@/lib/adult/pricing";
import { SET_SCENE_TOKEN_COST } from "@/lib/allowance";
import { getAdultSettings } from "@/lib/adult/settings";
import { getDb, type Db } from "@/lib/db";
import { TASTE_HOURS, TASTE_WRITES, tasteOpen, tasteRefusal } from "@/lib/adult/taste";
import { authFromCookieStore } from "@/lib/http";
import InviteForm from "./InviteForm";
import TasteForm from "./TasteForm";
import SubscribeForm from "./SubscribeForm";
import WhatsInside from "./WhatsInside";
import CastPreview from "@/app/CastPreview";
import { currentHere } from "../view";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "After Dark · Botchelor", robots: { index: false, follow: false } };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * Where "Subscribe to unlock" leads. With no payment processor set up (lib/adult/billing.ts), it's the invite-only beta
 * (lib/adult/invites.ts; David, 2026-10-31): a signed-in person asks for an invite (or sees where their request stands),
 * anyone else signs in first or joins the waitlist (tagged after-dark). With one: a sign-in prompt for a visitor who isn't signed in, else the price, what's
 * included, the two confirmations and the processor's checkout. Places where After Dark isn't offered never get here
 * (the After Dark layout shows its notice instead), and the subscribe API refuses them anyway.
 */
export default async function AfterDarkSubscribe({ searchParams }: { searchParams: SearchParams }) {
  const db = await getDb();
  const signedIn = authFromCookieStore(await cookies());
  const entitled = await canAfterDark(db, signedIn);
  const params = await searchParams;
  // An admin previews the landing the public door leads to (lib/adult/door.ts; the Not open yet settings link here):
  // ?preview=visitor as someone signed out, ?preview=signed-in as someone signed in who isn't in yet.
  const preview = entitled.ok && entitled.why === "admin" && (params.preview === "visitor" || params.preview === "signed-in") ? params.preview : null;
  if (entitled.ok && !preview) redirect("/after-dark");
  const auth = preview === "visitor" ? null : signedIn;
  // Where they came from (?source=verdict from the show's verdict card, ?source=refugees from an outreach post): kept
  // through the sign-in and sent with the invite request (lib/adult/bridge.ts).
  const source = inviteSource(params.source);
  const processors = configuredProcessors();
  // The free taste shows only once it's opened in the settings (lib/adult/taste.ts tasteOpen): off until then.
  const taste = tasteOpen((await getAdultSettings(db).catch(() => null))?.rollout);
  // Shorts to point at, only when there are some (the link to an empty page was the only taste there was).
  // Someone whose beta month or subscription has run out (lib/adult/lapsed.ts): told so, and what's next, before anything
  // else, instead of being asked to request the invite they already had.
  const ended = auth?.authenticated ? await endedPass(db, auth.userId).catch(() => null) : null;
  const shorts = Number((await db.query<{ n: number }>(`select count(*)::int as n from adult_shorts`).catch(() => ({ rows: [{ n: 0 }] }))).rows[0]?.n ?? 0);

  if (!processors.length) {
    return (
      <div className="after-dark-mode">
        <article className="after-dark">
          <p className="kicker">
            <Icon name="moon" /> After Dark
          </p>
          <h1>The private side of the season</h1>
          {preview && <PreviewNote as={preview} />}
          <AgeResult age={params.age} />
          <p>
            After Dark is where this season&apos;s cast (and your own characters, if you choose) carry on after the cameras stop: private, adults
            only, and never shown in the show.
          </p>
          {/* Their faces in the first screen (2026-12-06 audit, Dave "do all": on a phone it had no picture until the second
              screen), every one in the same frame. What's inside below no longer repeats them. */}
          <CastPreview line="This season's cast, and any of your own characters you bring." frameAll size={72} />
          {auth?.authenticated && ended ? (
            <>
              <EndedNotice ended={ended} billingOpen={false} />
              <section className="card" data-waitlist-lapsed>
                <p>Subscriptions open soon, with no invite needed. Leave your email and you&apos;ll hear the day they do.</p>
                <WaitlistForm refSlug="after-dark-lapsed" />
              </section>
            </>
          ) : auth?.authenticated ? (
            <>
              {taste && <TasteStep db={db} userId={auth.userId} />}
              <InviteStep db={db} userId={auth.userId} source={source} />
            </>
          ) : (
            <>
              <section className="card" data-invite-sign-in>
                {taste ? (
                  <p>
                    Try a free taste ({TASTE_HOURS} hours of scenes, no card), or ask for an invite to the beta. Both belong to an account, so sign
                    in first (or make one: it&apos;s free).
                  </p>
                ) : (
                  <p>Ask for an invite to the beta. It belongs to an account, so sign in first (or make one: it&apos;s free).</p>
                )}
                {/* One button on the page (the 2026-11-22 audit: two equal ones, and "start" said nothing of the invite). */}
                <Link className="button" href={`/account?next=${encodeURIComponent(invitePath(source))}`}>
                  Sign in to ask for an invite
                </Link>
                <p className="muted small" data-member-sign-in>
                  Already in? <Link href={`/account?next=${encodeURIComponent("/after-dark")}`}>Sign in</Link> and you&apos;re straight back to your
                  nights.
                </p>
              </section>
              <details className="ad-waitlist" data-waitlist>
                <summary>Email me when it opens</summary>
                <WaitlistForm refSlug="after-dark" />
              </details>
            </>
          )}
          {/* No processor, nothing for sale: the beta's terms, never a price (the 2026-11-22 audit). */}
          <WhatsInside shorts={shorts} price={null} betaDays={BETA_DAYS} cast={false} />
        </article>
      </div>
    );
  }

  const price = priceLabel(subscriptionPrice());
  const here = await currentHere();
  const textOnly = here.mode === "text_only";
  const settings = await getAdultSettings(db).catch(() => null);
  // The Studio (lib/adult/studio.ts) is in the subscription once it's opened past admins (its open_to setting).
  const studioOpen = settings?.studio.open_to === "entitled";
  // What the subscription includes, from the settings (#1005; David, 2026-10-30: an allowance, tokens for extras).
  const plan = includedPlan(settings);
  const narratedOpen = settings?.rollout.narrated === "everyone";
  // Step in (lib/adult/step-in.ts) is part of what's sold once its switch opens it to everyone.
  const stepInIncluded = settings?.rollout.companion === "everyone";
  return (
    <div className="after-dark-mode">
      <article className="after-dark" data-subscribe>
        <p className="kicker">
          <Icon name="moon" /> After Dark
        </p>
        <h1>The private side of the season</h1>
        {preview && <PreviewNote as={preview} />}
        <AgeResult age={params.age} />
        {params.done === "1" && (
          <p className="notice notice-ok" data-subscribe-done>
            Thanks. Your subscription opens as soon as the payment is confirmed, usually within a minute: refresh this page. It renews monthly at{" "}
            {price} until you cancel, and you can cancel any time from <Link href="/account">your account</Link> or <Link href="/cancel">online</Link>.
          </p>
        )}
        {params.declined === "1" && <p className="error">The payment didn&apos;t go through. Nothing was charged; you can try again below.</p>}
        {ended && params.done !== "1" && <EndedNotice ended={ended} billingOpen />}
        <p>
          After Dark is where this season&apos;s cast (and your own characters, if you choose) carry on after the cameras stop: private, adults
          only, and never shown in the show.
        </p>
        <CastPreview line="This season's cast, and any of your own characters you bring." frameAll size={72} />
        <section className="card">
          <h2>
            {price} a month <span className="muted small">renews monthly until you cancel</span>
          </h2>
          <ul>
            <li>Private scenes with this season&apos;s cast and your own characters, picked up where you left off.</li>
            <li data-included-chapters>
              Unlimited chapters, no tokens (fair use: {plan.steps} scene steps a month).
            </li>
            {stepInIncluded && (
              <li data-included-step-in>
                Step in: you in the scene with one of them, one to one. Unlimited replies (fair use: {plan.replies.toLocaleString("en-US")} a month).
              </li>
            )}
            {/* Narrated nights and chapter stories (docs/writing-styles.md): said once the "narrated" rollout switch opens them. */}
            {narratedOpen && <li data-included-narrated>Narrated nights: your scenes told as prose, like a novel, and any chapter as a story. Included.</li>}
            {textOnly ? (
              <li data-text-only>
                Here After Dark is the scenes only: pictures, video and voice aren&apos;t available where you&apos;re connecting from.
              </li>
            ) : (
              <>
                <li data-included-media>
                  {plan.pictures} pictures a month and {plan.clips} short clip{plan.clips === 1 ? "" : "s"} a month, included, with voiced lines.
                </li>
                <li data-extras>
                  Extras: each clip past those {tokensWord(plan.clipTokens)}, the video of the night {tokensWord(plan.reelTokens)}, a talking moment{" "}
                  {tokensWord(plan.clipTokens)}, taking them somewhere else mid-night {tokensWord(SET_SCENE_TOKEN_COST)}.{" "}
                  {adTokensOn() ? (
                    <>
                      Tokens come in packs, from {priceLabel(tokenPacks()[0]!.usd)} for {tokenPacks()[0]!.tokens}, bought on After Dark once you&apos;re in.
                    </>
                  ) : (
                    <>
                      Token packs for those extras go on sale when After Dark&apos;s own billing opens.
                    </>
                  )}
                </li>
                {studioOpen && <li data-studio>The Studio: private photo shoots of your own characters (each shoot uses tokens).</li>}
              </>
            )}
            <li>Cancel any time online. What you&apos;ve paid for stays open to the end of the month.</li>
          </ul>
        </section>
        <WhatsInside shorts={shorts} price={null} betaDays={null} cast={false} />
        {taste && auth?.authenticated && <TasteStep db={db} userId={auth.userId} />}
        {auth?.authenticated ? (
          <SubscribeForm
            price={price}
            options={processors.map((id) => ({ id, label: PROCESSOR_INFO[id].label, statement: PROCESSOR_INFO[id].statement }))}
          />
        ) : (
          <section className="card" data-subscribe-sign-in>
            <p>Subscriptions belong to an account, so sign in first (or make one: it&apos;s free).</p>
            <Link className="button" href={`/account?next=${encodeURIComponent("/after-dark/subscribe")}`}>
              Sign in to subscribe
            </Link>
          </section>
        )}
        <p className="muted small">
          <Link href="/terms">Terms</Link> · <Link href="/privacy">Privacy</Link> · <Link href="/cancel">Cancel a subscription</Link>
        </p>
      </article>
    </div>
  );
}

/** An admin's preview of the landing, saying so (nothing sent from it is real for a visitor). */
function PreviewNote({ as }: { as: "visitor" | "signed-in" }) {
  return (
    <p className="notice" data-preview={as}>
      🛠 Admin preview: this is the page {as === "visitor" ? "a signed-out visitor" : "a signed-in visitor who isn't in yet"} lands on once the public door
      is open (<Link href="/admin/after-dark/settings?tab=rollout">Settings → Rollout</Link>).
    </p>
  );
}

/** How an age check went, on the way back from Didit (app/api/after-dark/verify/return). */
function AgeResult({ age }: { age: string | string[] | undefined }) {
  if (age === "passed") return <p className="notice notice-ok" data-age-result="passed">You&apos;ve verified your age. After Dark is open to you here for a year.</p>;
  if (age === "failed") return <p className="error" data-age-result="failed">The age check didn&apos;t pass, so After Dark stays as it was here.</p>;
  if (age === "pending") return <p className="notice" data-age-result="pending">Your age check is still being looked at. Refresh in a minute or two.</p>;
  return null;
}

/**
 * The free taste (lib/adult/taste.ts), for a signed-in person who can still start one, in a place where After Dark is
 * fully open; nothing otherwise (a used taste says so, so the person knows why it's gone).
 */
async function TasteStep({ db, userId }: { db: Db; userId: string }) {
  const here = await currentHere();
  if (here.mode !== "open") return null;
  const refused = await tasteRefusal(db, userId);
  if (refused === "already_had") {
    return (
      <p className="notice" data-taste-used>
        You&apos;ve had your free taste. Subscribe to carry on where you left off.
      </p>
    );
  }
  if (refused) return null;
  return <TasteForm hours={TASTE_HOURS} steps={TASTE_WRITES} />;
}

/**
 * What ran out, and when (lib/adult/lapsed.ts): a beta month or a subscription. With billing open it leads to the
 * subscription below; without, to the waitlist beside it. Their nights aren't deleted when a pass ends, so it says so.
 */
function EndedNotice({ ended, billingOpen }: { ended: EndedPass; billingOpen: boolean }) {
  const when = ended.ended ? ` on ${ended.ended.toLocaleDateString("en-US", { day: "numeric", month: "long", timeZone: "UTC" })}` : "";
  const what = ended.kind === "beta" ? `Your free month in the beta ended${when}.` : `Your subscription ended${when}.`;
  return (
    <p className="notice" data-pass-ended={ended.kind}>
      {what} Everything you made is still here{billingOpen ? ": subscribe below to carry on where you left off." : "."}
    </p>
  );
}

/** A signed-in person's step in the beta: their request's status, or the form to ask. */
async function InviteStep({ db, userId, source }: { db: Awaited<ReturnType<typeof getDb>>; userId: string; source: string | null }) {
  const invite = await getInvite(db, userId);
  if (invite?.status === "pending") {
    return (
      <p className="notice" data-invite-status="pending">
        Your request is in. You&apos;ll get an email when it&apos;s approved.
      </p>
    );
  }
  if (invite?.status === "declined") {
    return (
      <p className="notice" data-invite-status="declined">
        We can&apos;t offer you a place in the beta right now. Subscriptions open later, with no invite needed.
      </p>
    );
  }
  // Approved with no pass open: the month ran out, and the page above says so (EndedNotice); never the form again.
  if (invite?.status === "approved") return null;
  // The invite is answered by email, so an account without a confirmed one is asked for it here, not after ticking the
  // boxes (2026-11-28 run: sign-up says "no email needed", then the invite came back needs_email with no way on).
  if (!(await accountEmail(db, userId))) {
    return (
      <div className="card" data-invite-needs-email>
        <h2>Ask for an invite</h2>
        <p>
          Invites are answered by email, and your account doesn&apos;t have one yet. <Link href="/account#email-notifications">Add an email in your account</Link>,
          confirm it, then come back here to ask.
        </p>
      </div>
    );
  }
  return <InviteForm days={BETA_DAYS} source={source} />;
}
