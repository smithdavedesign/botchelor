import Link from "next/link";
import { Fragment } from "react";
import { fillNodes } from "@/app/fillNodes";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { IN_ENGLISH, listParts, midSentence, type PageWords } from "@/lib/i18n/words";
import { TOOLS_PATH, toolsFor, type FreeTool } from "@/lib/tools";

/**
 * The other free tools in one line, then the hub (lib/tools.ts): at the end of each tool's page and each ship page, so
 * someone who lands on one from a search finds the rest, and so does a crawler. `current` is the tool the page belongs
 * to (a ship page is the ship name generator's); `words` is the page's language, English without it (the place name
 * generator's page is in English only).
 */
export default function MoreTools({ current, words = IN_ENGLISH }: { current: string; words?: PageWords }) {
  const { t, locale, to } = words;
  const others = toolsFor(locale).filter((tool) => tool.path !== current);
  // "OC name generator" is a heading and a word in a sentence: one text in English, whose translation opens with a capital.
  const inline = (tool: FreeTool) => (locale === DEFAULT_LOCALE ? t(tool.inline) : midSentence(locale, t(tool.inline)));
  const named = listParts(locale, others.map((tool) => t("the {tool}", { tool: inline(tool) })));

  return (
    <p className="muted small more-tools">
      {fillNodes(t("More free tools: {tools}. {all}."), {
        tools: named.map(({ text, item }, i) => (
          <Fragment key={i}>
            {item === null ? text : fillNodes(t("the {tool}"), { tool: <Link href={to(others[item].path)}>{inline(others[item])}</Link> })}
          </Fragment>
        )),
        all: <Link href={to(TOOLS_PATH)}>{t("All the free OC tools")}</Link>,
      })}
    </p>
  );
}
