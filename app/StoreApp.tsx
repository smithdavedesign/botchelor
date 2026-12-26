"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { keepStoreAppCookie } from "@/lib/store-app";

/**
 * Whether this page is open in the Google Play app (lib/store-app.ts), handed down by the root layout. Nothing is sold in
 * the app, so an offer to buy, or a link to a page that sells, goes inside NotInStoreApp or asks useStoreApp first
 * (tests/store-app.test.ts finds one that doesn't).
 */
const StoreAppContext = createContext(false);

export default function StoreAppProvider({ on, children }: { on: boolean; children: ReactNode }) {
  useEffect(() => {
    const keep = () => {
      if (document.visibilityState === "visible" && keepStoreAppCookie(on)) location.reload();
    };
    keep();
    document.addEventListener("visibilitychange", keep);
    return () => document.removeEventListener("visibilitychange", keep);
  }, [on]);
  return <StoreAppContext.Provider value={on}>{children}</StoreAppContext.Provider>;
}

export const useStoreApp = (): boolean => useContext(StoreAppContext);

/** Its children on the site; `instead` (nothing, by default) in the app. */
export function NotInStoreApp({ children, instead = null }: { children: ReactNode; instead?: ReactNode }) {
  return useStoreApp() ? instead : children;
}
