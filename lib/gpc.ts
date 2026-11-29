/**
 * Global Privacy Control (https://globalprivacycontrol.org): a browser setting that says "don't sell or share my
 * data", sent on every request as `Sec-GPC: 1` (and readable in the page as navigator.globalPrivacyControl). US state
 * privacy laws (California's first) treat it as an opt-out of sale. The one thing here that a law may count as a sale is
 * the research-partner licence (lib/ml-consent.ts), so while a browser sends the signal that licence is off for the
 * account signed in on it: an opt-in already given is turned off (honourGpc), and a new one isn't taken
 * (app/api/me/partner-consent). Nothing else on the site is sold or shared for advertising. A leaf: no imports.
 */
export const gpcOn = (headers: Headers): boolean => headers.get("sec-gpc")?.trim() === "1";
