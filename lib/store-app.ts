/**
 * Botchelor's Google Play app (android/, docs/android.md): this same site, opened full screen by a small Android app.
 *
 * Google's rules for it differ from the web's in two ways, so a visit from the app is told apart here:
 *  - **Nothing is sold in it.** An app may not send people to a way of paying other than Google's own (Play's Payments
 *    policy, section 4: "in-app webviews, buttons, links, messaging, advertisements, or other calls to action"). An app
 *    that sells nothing is allowed, and what someone already has still works in it. So the pages that sell are closed
 *    (closedInStoreApp), their links and offers aren't drawn (app/StoreApp.tsx), and the checkouts refuse.
 *  - **After Dark isn't in it**, not even that it exists (Play's Sexual Content policy): it reads as not offered, the way
 *    it does in a place where it isn't (lib/adult/place.ts), and the gallery shows its safest rating only.
 *
 * How a visit is known: the app opens every address with STORE_APP_PARAM, and Android names the app as the referrer. The
 * proxy then sets a session cookie, so the rest of the visit is known too. The app and Chrome share one cookie jar, so
 * the same phone's Chrome would keep the app's rules: storeAppScript takes the cookie back there.
 *
 * Edge-safe and dependency-free: proxy.ts imports it.
 */

/** The app's id on Google Play. It can never change once the app is published. */
export const ANDROID_PACKAGE = "com.botchelor.app";
/** The query the app adds to the address it opens (android/app/src/main/java/com/botchelor/app/LauncherActivity.java). */
export const STORE_APP_PARAM = "bz_app";
export const STORE_APP_COOKIE = "bz_app";
/** The request header the proxy hands a page in the app (never trusted from outside: the proxy drops it first). */
export const STORE_APP_HEADER = "x-bz-app";
export const STORE_APP_VALUE = "play";
/** Where a closed page's address goes in the app (app/not-in-app/page.tsx). */
export const NOT_IN_APP_PATH = "/not-in-app";

const REFERRER = `android-app://${ANDROID_PACKAGE}`;

/** Whether this page load came straight from the app: its query, or Android's referrer. */
export function openedByStoreApp(search: URLSearchParams, referrer: string | null | undefined): boolean {
  if (search.get(STORE_APP_PARAM) === STORE_APP_VALUE) return true;
  return referrer === REFERRER || Boolean(referrer?.startsWith(`${REFERRER}/`));
}

/** Whether a Cookie header carries the app's mark. */
export function hasStoreAppCookie(cookieHeader: string | null | undefined): boolean {
  return (cookieHeader ?? "").split(";").some((c) => c.trim() === `${STORE_APP_COOKIE}=${STORE_APP_VALUE}`);
}

/** Whether this request is from the app: the proxy's word on a page, the cookie on an API call. */
export function inStoreApp(headers: Headers): boolean {
  return headers.get(STORE_APP_HEADER) === STORE_APP_VALUE || hasStoreAppCookie(headers.get("cookie"));
}

/** The pages that sell something or lead to After Dark. One ending in "/" covers itself and everything under it. */
export const STORE_APP_SALES = ["/shop/", "/pricing/", "/companion/plan/", "/market/", "/agents/pricing/", "/after-dark/", "/admin/after-dark/", "/2257/"] as const;
/** What's closed in the app: those, and the behind-the-scenes pages, which name what After Dark runs on and costs. */
export const STORE_APP_CLOSED = [...STORE_APP_SALES, "/about/", "/costs/", "/making-of/"] as const;

/** Whether a page (its address without a language prefix) is closed in the app. */
export function closedInStoreApp(pathname: string): boolean {
  const path = pathname.endsWith("/") ? pathname : `${pathname}/`;
  return STORE_APP_CLOSED.some((root) => path.startsWith(root));
}

/** What a checkout answers in the app. A 403: nothing was charged, and nothing here can be. */
export const NOT_SOLD_IN_APP = { error: "not_sold_in_app", message: "Nothing is sold in the app. Nothing was charged." } as const;

/**
 * Run on a page the app's cookie came with. In the app (it was just opened by it, or this tab was, or the page has no
 * browser bar) nothing happens. In the same phone's Chrome it takes the cookie back and loads the page again as the site.
 */
export const storeAppScript = `(function(){try{var s=sessionStorage,k=${JSON.stringify(STORE_APP_COOKIE)},v=${JSON.stringify(STORE_APP_VALUE)};
if(new URLSearchParams(location.search).get(${JSON.stringify(STORE_APP_PARAM)})===v||document.referrer.indexOf(${JSON.stringify(REFERRER)})===0)s.setItem(k,v);
if(s.getItem(k)===v)return;
if(["standalone","fullscreen","minimal-ui"].some(function(d){return matchMedia("(display-mode: "+d+")").matches}))return;
document.cookie=k+"=; Path=/; Max-Age=0; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");
if(document.cookie.indexOf(k+"="+v)<0)location.reload()}catch(e){}})()`;

/**
 * The other half, for the app's own tab: the same phone's Chrome may have taken the cookie back while the app was behind it.
 * Puts it back when the app is in front again, and says whether this page has to load again as the app's. False anywhere
 * but in the app.
 */
export function keepStoreAppCookie(asApp: boolean): boolean {
  try {
    if (sessionStorage.getItem(STORE_APP_COOKIE) !== STORE_APP_VALUE) return false;
    if (!hasStoreAppCookie(document.cookie)) {
      document.cookie = `${STORE_APP_COOKIE}=${STORE_APP_VALUE}; Path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    }
    // Only when the cookie took: a browser that refuses it would load the page for ever.
    return !asApp && hasStoreAppCookie(document.cookie);
  } catch {
    return false; // storage is off: the app's rules hold for the pages its address opens
  }
}

/**
 * The Digital Asset Links statement (/.well-known/assetlinks.json) that proves the app and the site are one owner's:
 * without it Android shows a browser bar over the app. `ANDROID_CERT_SHA256` holds the signing certificates'
 * fingerprints, comma-separated, as Play Console shows them (App integrity). They're public, not secrets. Null until one
 * is set.
 */
export function assetLinks(env: Record<string, string | undefined> = process.env): object[] | null {
  const prints = (env.ANDROID_CERT_SHA256 ?? "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  if (!prints.length) return null;
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name: ANDROID_PACKAGE, sha256_cert_fingerprints: prints },
    },
  ];
}
