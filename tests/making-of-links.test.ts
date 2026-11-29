import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import EpisodesIndex from "@/app/episodes/page";
import de from "@/lib/i18n/messages/de";

describe("ways in", () => {
  it("links the making-of from every page's footer and from the press kit", () => {
    const layout = readFileSync("app/layout.tsx", "utf8");
    expect(layout).toContain('<li><Link prefetch={false} href="/making-of">{t("The making of")}</Link></li>');
    expect(readFileSync("app/press/page.tsx", "utf8")).toContain('<Link href="/making-of">');
    expect(JSON.stringify(de)).toContain("The making of");
  });

  it("opens the public README on what it is and what it's built with, and its screenshots on the show, not After Dark", () => {
    const readme = readFileSync("README.md", "utf8");
    const top = readme.slice(0, readme.indexOf("## "));
    expect(top).toContain("**In short:**");
    expect(top).toContain("**Stack:**");
    const shots = readme.slice(readme.indexOf("## Screenshots"));
    expect(shots.match(/^### (.*)$/m)?.[1]).not.toMatch(/^After Dark/);
  });

  it("sends a guessed /episodes to the list of episodes, /watch, for good", () => {
    let thrown: unknown;
    try {
      EpisodesIndex();
    } catch (e) {
      thrown = e;
    }
    const digest = String((thrown as { digest?: string })?.digest ?? "");
    expect(digest).toMatch(/^NEXT_REDIRECT;replace;\/watch;308;/);
  });
});
