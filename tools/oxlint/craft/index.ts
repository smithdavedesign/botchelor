import { defineRule, eslintCompatPlugin } from "@oxlint/plugins";

import type { ESTree } from "@oxlint/plugins";

/*
 * Botchelor's own craft rules (2026-12-20), from the AI factory upgrade spec's second round: Dex Horthy's
 * "12 Rules for a Software Factory That Doesn't Ship Slop", the anti-slop rule lists of miqdadbadjuber/anti-slop
 * and the No AI Slop Manifesto, restated as lint rules. The same checks run in RepoHQ's factory judge
 * (factory/lib/anti-slop.ts there) and in idea-factory builds (lib/slop-scan.js).
 */

/** Marketing copy that marks a page as template output. */
const STOCK_COPY = new RegExp(
  [
    "welcome to the future of",
    "supercharge your",
    "unlock the (?:power|potential) of",
    "revolutioni[sz]e (?:the way|your)",
    "take your \\w+ to the next level",
    "seamless(?:ly)? integrat",
    "next[- ]gen(?:eration)? \\w+ platform",
    "game[- ]chang(?:er|ing)",
    "cutting[- ]edge solution",
    "empower(?:s|ing)? (?:you|your|teams|businesses) to",
    "elevate your",
    "lorem ipsum",
    "trusted by (?:thousands|millions|leading)",
  ].join("|"),
  "i",
);

/** Comments that narrate the next line instead of saying why. */
const NARRATING = new RegExp(
  String.raw`^\s*\*?\s*(?:` +
    [
      "initiali[sz]e (?:the |a |an )?\\w+$",
      "import (?:the |necessary |required )?(?:modules|dependencies|libraries|packages|react|components)",
      "define (?:the |a |an )?(?:function|variable|constant|component|interface|type|props)$",
      "create (?:a |an |the )?new \\w+$",
      "set (?:the |up the )?(?:variable|state|value)$",
      "return (?:the )?(?:result|value|response|component|data|jsx)$",
      "call (?:the )?(?:function|api|method)$",
      "(?:loop|iterate) (?:through|over) (?:the |each |all )?\\w+$",
      "increment (?:the )?\\w+$",
      "export (?:the )?(?:component|function|module|default)$",
      "main (?:function|component|logic)$",
      "helper functions?$",
      "end of (?:function|file|component|loop)$",
      "(?:render|return) (?:the )?(?:ui|jsx|component|markup)$",
    ].join("|") +
    ")",
  "i",
);

/** A hard-coded colour value: hex, rgb()/rgba() or hsl()/hsla(). */
const RAW_COLOUR = /^\s*(?:#[0-9a-f]{3,8}|(?:rgb|hsl)a?\([^)]*\))\s*$/i;

function inJsx(node: ESTree.Node): boolean {
  const parent = node.parent;
  return parent?.type === "JSXAttribute" || parent?.type === "JSXExpressionContainer";
}

/** True for a value inside `style={{ … }}` on a JSX element. */
function inStyleProp(node: ESTree.Node): boolean {
  let current: ESTree.Node | null | undefined = node.parent;
  for (let depth = 0; current && depth < 6; depth++) {
    if (current.type === "JSXAttribute") {
      return current.name.type === "JSXIdentifier" && current.name.name === "style";
    }
    current = current.parent;
  }
  return false;
}

/** Visitors read stock marketing copy as the mark of a template page. */
export const noStockCopyRule = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Disallow stock AI marketing copy in what visitors read." },
    messages: { stockCopy: 'Stock marketing copy ("{{phrase}}"). Say what Botchelor does in plain words.' },
    schema: [],
  },
  createOnce(context) {
    const check = (node: ESTree.Node, text: string) => {
      const hit = STOCK_COPY.exec(text);
      if (hit) context.report({ node, messageId: "stockCopy", data: { phrase: hit[0] } });
    };
    return {
      JSXText(node) {
        check(node, node.value);
      },
      Literal(node) {
        if (typeof node.value === "string" && inJsx(node)) check(node, node.value);
      },
    };
  },
});

/** A comment that restates the code costs a reader time and says nothing. */
export const noNarratingCommentRule = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Disallow comments that restate the next line." },
    messages: { narrating: "This comment restates the code. Say why, or delete it." },
    schema: [],
  },
  createOnce(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const first = comment.value.split("\n").find((line) => line.trim().length > 0) ?? "";
          if (NARRATING.test(first.trim())) context.report({ node: comment, messageId: "narrating" });
        }
      },
    };
  },
});

/** Colours come from the tokens in app/globals.css (--ink, --paper, --card …), not inline values. */
export const noRawColourRule = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Disallow hard-coded colours in JSX style props; use the CSS variables." },
    messages: { rawColour: "Hard-coded colour {{value}}. Use a token from app/globals.css, e.g. var(--ink)." },
    schema: [],
  },
  createOnce(context) {
    return {
      Literal(node) {
        if (typeof node.value === "string" && RAW_COLOUR.test(node.value) && inStyleProp(node)) {
          context.report({ node, messageId: "rawColour", data: { value: node.value } });
        }
      },
    };
  },
});

const craftPlugin = eslintCompatPlugin({
  meta: { name: "craft" },
  rules: {
    "no-stock-copy": noStockCopyRule,
    "no-narrating-comment": noNarratingCommentRule,
    "no-raw-colour": noRawColourRule,
  },
});

export default craftPlugin;
