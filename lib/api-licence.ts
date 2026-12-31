/**
 * The API licence page (Agent World phase 6, "API licensing", 2026-12-31): when a business needs a licence to build on
 * the agent tools and the API, what one covers, and how to ask (app/legal/api-licence).
 *
 * Built and OFF. The page answers 404, and nothing links to it, until API_LICENCE=1: its words are a draft for the
 * owner to approve, and no price is set (a licence's fee is whatever that licence says). Turning it on publishes the
 * page, a line on the agents' pricing page and a line in /llms.txt. It grants nothing by itself: a licence is a signed
 * agreement, made outside the site.
 */
type Env = Record<string, string | undefined>;

export const API_LICENCE_PATH = "/legal/api-licence";

/** Whether the API licence page is published. Off unless API_LICENCE is exactly "1". */
export const apiLicenceOn = (env: Env = process.env): boolean => env.API_LICENCE?.trim() === "1";
