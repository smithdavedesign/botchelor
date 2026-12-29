/**
 * Google Analytics never sees After Dark (the adult tier, lib/adult): no hit, page_view or event, from /after-dark/* or
 * /admin/after-dark/*, and no After Dark address or title in any later hit (terms review, 2026-10-22; docs/after-dark.md
 * "Terms fixes").
 *
 * The switch is gtag.js's own opt-out, window["ga-disable-<measurement id>"] = true, which it checks on every event it
 * sends. A script in <head> (app/layout.tsx) sets it before gtag.js loads:
 *  - on a page load of an After Dark page, or of a page reached from one (document.referrer would be its address);
 *  - in a client-side navigation, before the address changes to an After Dark page: it wraps history.pushState and
 *    replaceState first, so it sits beneath Next's router and gtag's history listener, which wrap them later;
 *  - and once up, it stays up until the next full page load: gtag's next page_view in the app would carry the After
 *    Dark address as its page_referrer, so a tab that has shown After Dark sends GA nothing more.
 * The site's own events (app/conversion.ts) check the same switch, and nothing here sends a page title or address
 * explicitly. Our own engagement log (app/engagement.ts) still counts these pages, by path only, without button labels.
 *
 * Nor does it see the pages an emailed link opens with its token in the query (2026-12-29): /email/confirm,
 * /email/confirm-recovery and /email/unsubscribe. Such a token names an account and its address, and still works for
 * a while; GA was being sent it as the page's address, and on the next page as the referrer. The same switch covers
 * both.
 *
 * The pages that keep their secret after the # (/email/open, /email/reset-password) are off too, on the page itself
 * only (GA_OFF_HERE). What follows a # reaches no server, but gtag.js reads the whole address, # and all, and the page
 * takes its secret out of the address only once its own script runs: whichever ran first decided whether Google was
 * sent a link that still signed somebody in. The page after them is counted like any other, since a referrer never
 * carries what follows a #: a sign-up made by pressing a chat's link is still counted there.
 */

/** After Dark's pages (/after-dark and /admin/after-dark, and everything under them), and the emailed-token pages above. */
export const GA_OFF_PATH = /^\/(?:(?:admin\/)?after-dark|email\/(?:confirm|confirm-recovery|unsubscribe))(?:\/|$)/i;

/** Set on window with the measurement id's flag, so code that doesn't know the id can check the switch. */
export const GA_OFF_FLAG = "__bzGaOff";

/** The pages whose secret sits after the #: off on the page itself, and not on the one after it. */
export const GA_OFF_HERE = /^\/email\/(?:open|reset-password)(?:\/|$)/i;

/** Whether GA is off for a page's path (the head script tests the same patterns). */
export function gaOffPath(pathname: string): boolean {
  return GA_OFF_PATH.test(pathname) || GA_OFF_HERE.test(pathname);
}

/** Whether this tab has turned GA off (the head script's flag). */
export function gaOff(w: object = globalThis): boolean {
  return (w as Record<string, unknown>)[GA_OFF_FLAG] === true;
}

/**
 * The <head> script: the rules above, in plain ES5 (plus URL), run before gtag.js. `gaId` is the GA4 measurement id
 * (lib/tracking.ts only passes a well-formed one); without one it still sets GA_OFF_FLAG. Navigation never depends on
 * it: the history wrappers always call through, whatever the check does.
 */
export function gaGuardScript(gaId: string | null): string {
  const keys = JSON.stringify([GA_OFF_FLAG, ...(gaId ? [`ga-disable-${gaId}`] : [])]);
  const re = `new RegExp(${JSON.stringify(GA_OFF_PATH.source)},"i")`;
  const here = `new RegExp(${JSON.stringify(GA_OFF_HERE.source)},"i")`;
  return (
    `(function(w){try{var re=${re},here=${here},k=${keys},h=w.history;` +
    `function off(){for(var i=0;i<k.length;i++)w[k[i]]=true}` +
    `function path(u){try{return new URL(String(u),w.location.href).pathname}catch(e){return ""}}` +
    `function hit(u){return re.test(path(u))}` +
    `function at(p){return re.test(p)||here.test(p)}` +
    `if(at(w.location.pathname)||(w.document.referrer&&hit(w.document.referrer)))off();` +
    `["pushState","replaceState"].forEach(function(m){var o=h[m];if(typeof o!=="function")return;` +
    `h[m]=function(s,t,u){try{if(u!=null&&at(path(u)))off()}catch(e){}return o.apply(h,arguments)}});` +
    `w.addEventListener("popstate",function(){if(at(w.location.pathname))off()})}catch(e){}})(window);`
  );
}
