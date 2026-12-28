import Link from "next/link";
import { Fragment } from "react";
import { fillNodes } from "@/app/fillNodes";
import { IN_ENGLISH, listParts, type PageWords } from "@/lib/i18n/words";
import { TOOLS_PATH, toolsFor } from "@/lib/tools";

/**
 * The other free tools in one line, then the hub (lib/tools.ts): at the end of each tool's page and each ship page, so
 * someone who lands on one from a search finds the rest, and so does a crawler. `current` is the tool the page belongs
 * to (a ship page is the ship name generator's); `words` is the page's language, English without it (the place name
 * generator's page is in English only).
 */
export default function MoreTools({ current, words = IN_ENGLISH }: { current: string; words?: PageWords }) {
  const { t, locale, to } = words;
  const others = toolsFor(locale).filter((tool) => tool.path !== current);
  const named = listParts(locale, others.map((tool) => t("the {tool}", { tool: t(tool.inline) })));

  return (
    <p className="muted small more-tools">
      {fillNodes(t("More free tools: {tools}. {all}."), {
        tools: named.map(({ text, item }, i) => (
          <Fragment key={i}>
            {item === null ? text : fillNodes(t("the {tool}"), { tool: <Link href={to(others[item].path)}>{t(others[item].inline)}</Link> })}
          </Fragment>
        )),
        all: <Link href={to(TOOLS_PATH)}>{t("All the free OC tools")}</Link>,
      })}
    </p>
  );
}
