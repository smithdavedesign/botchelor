/**
 * Finds words shown to a visitor that aren't translated (docs/i18n.md): text between JSX tags, a string shown as it is
 * (`{"…"}`, `{x ? "…" : "…"}`), and the text props a person reads or hears (aria-label, title, placeholder, alt,
 * label), when they hold letters and aren't inside t(). Text a library function builds isn't seen: pass it `t`.
 *
 *   npx tsx scripts/i18n-untranslated.ts app/page.tsx …   # prints each one, with its line
 *   npx tsx scripts/i18n-untranslated.ts --baseline        # rewrites tests/i18n-baseline.json from the code as it is
 *
 * tests/i18n-coverage.test.ts holds every page to its baseline: a new file has none, and a file's count only goes down.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const TEXT_PROPS = new Set(["aria-label", "title", "placeholder", "alt", "label", "aria-description"]);

/**
 * Fields of an object that hold words a visitor reads, wherever the object is shown (a nav link's `label`, a card's
 * `title` and `blurb`, a page's metadata `title` and `description`, an FAQ's `q` and `a`). Text written in one of these
 * outside `t()`/`msg()` never reached the JSX the checks above read, so it slipped past them until 2026-12-09.
 */
const TEXT_FIELDS = new Set([
  "label", "title", "description", "blurb", "cta", "heading", "headline", "text", "body", "hint", "sub", "subtitle",
  "caption", "question", "answer", "q", "a", "empty", "tagline", "line", "note", "kicker", "eyebrow", "lede", "summary",
  "detail", "button", "help", "placeholder", "alt", "desc", "tip", "message", "intro", "error", "ariaLabel",
]);

/** Setters and calls that put a sentence on screen: `setError("…")`, `setNote("…")`, `toast("…")`. */
const SHOWN_CALL = /^(set\w*(Error|Msg|Message|Note|Status|Hint|Notice|Toast|Label|Text|Tip)|toast|flash|notify|say)$/;

/**
 * Calls a library refuses with: `fail(404, "not_found", "No such chat.")`, `told({ of: "…" })`. The sentence reaches a
 * page through the route (app/api/refusal.ts turnAway), which can only translate one the library marked with `msg()`.
 */
const REFUSES = /^(fail|no|refuse|refused|refusal|told)$/;
/** A whole sentence, which an error's code ("not_found") never is. */
const sentence = (s: string) => /^\W*[A-Z{].*\s.*\S$/s.test(s.trim());

/** Prose: two words or more, or one capitalised word, and not a path, an address, a class list or code. */
const prose = (s: string) =>
  /[A-Za-z]{2,}/.test(s) && !/^(\/|https?:|mailto:|#|\.)/.test(s) && !/^[a-z0-9_.:/-]+$/.test(s) && !(/^[a-z0-9_:/ -]+$/.test(s) && /[-_:]/.test(s)) && (/\s/.test(s.trim()) || /^[A-Z][a-z]{2,}/.test(s));

export type Untranslated = { file: string; line: number; text: string };

/** A string a person reads: some letters, not a lone symbol, number, class name or code. */
const readable = (s: string) => /[A-Za-z]{2,}/.test(s.replace(/&[a-z]+;/g, ""));

export function untranslated(file: string, src = readFileSync(file, "utf8")): Untranslated[] {
  // Only a .tsx file holds tags: read as one, a library's `<T>(read: …) =>` opens a tag that swallows the rest of it.
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.TSX);
  const out: Untranslated[] = [];
  const add = (node: ts.Node, text: string) => {
    const t = text.replace(/\s+/g, " ").trim();
    if (!readable(t)) return;
    // `i18n-ok` on the line (or the line above) marks a name, a brand or code that stays as it is.
    const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line;
    const lines = src.split("\n");
    if (/i18n-ok/.test(lines[line] ?? "") || /i18n-ok/.test(lines[line - 1] ?? "")) return;
    out.push({ file, line: line + 1, text: t });
  };
  const literals = (e: ts.Expression, out: { node: ts.Node; text: string }[] = []) => {
    if (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isSatisfiesExpression(e)) literals(e.expression, out);
    else if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) out.push({ node: e, text: e.text });
    else if (ts.isTemplateExpression(e)) out.push({ node: e, text: [e.head.text, ...e.templateSpans.map((sp) => sp.literal.text)].join(" … ") });
    else if (ts.isArrayLiteralExpression(e)) for (const el of e.elements) literals(el as ts.Expression, out);
    else if (ts.isConditionalExpression(e)) {
      literals(e.whenTrue, out);
      literals(e.whenFalse, out);
    } else if (ts.isBinaryExpression(e) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.AmpersandAmpersandToken].includes(e.operatorToken.kind)) literals(e.right, out);
    return out;
  };
  const addProse = (found: { node: ts.Node; text: string }[]) => {
    for (const f of found) if (prose(f.text.trim())) add(f.node, f.text);
  };
  const visit = (node: ts.Node) => {
    // A text field of an object (`label: "Watch"`) and a setter that shows a sentence (`setError("…")`).
    if (ts.isPropertyAssignment(node) && TEXT_FIELDS.has(node.name.getText(sf).replace(/^["']|["']$/g, ""))) addProse(literals(node.initializer));
    else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && SHOWN_CALL.test(node.expression.text) && node.arguments[0]) addProse(literals(node.arguments[0]));
    else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && REFUSES.test(node.expression.text)) {
      for (const arg of node.arguments) {
        const said = ts.isObjectLiteralExpression(arg) ? arg.properties.flatMap((p) => (ts.isPropertyAssignment(p) && p.name.getText(sf) === "of" ? literals(p.initializer) : [])) : literals(arg);
        addProse(said.filter((f) => sentence(f.text)));
      }
    }
    if (ts.isJsxText(node)) add(node, node.getText(sf));
    // The text props a person reads, and a component's own text props (`<SetHero kicker="…" lede="…">`).
    else if (ts.isJsxAttribute(node) && (TEXT_PROPS.has(node.name.getText(sf)) || TEXT_FIELDS.has(node.name.getText(sf))) && node.initializer) {
      const init = node.initializer;
      if (ts.isStringLiteral(init)) add(init, init.text);
      else if (ts.isJsxExpression(init) && init.expression && ts.isTemplateExpression(init.expression)) add(init, [init.expression.head.text, ...init.expression.templateSpans.map((s) => s.literal.text)].join(" … "));
      else if (ts.isJsxExpression(init) && init.expression && (ts.isStringLiteral(init.expression) || ts.isNoSubstitutionTemplateLiteral(init.expression))) add(init, init.expression.text);
    } else if (ts.isJsxExpression(node) && node.expression && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) {
      // A string shown as it is: `{"…"}`, `{x ? "…" : "…"}`, `{x && "…"}`.
      const shown = (e: ts.Expression): void => {
        if (ts.isParenthesizedExpression(e)) shown(e.expression);
        else if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) add(e, e.text);
        else if (ts.isTemplateExpression(e)) add(e, [e.head.text, ...e.templateSpans.map((sp) => sp.literal.text)].join(" … "));
        else if (ts.isConditionalExpression(e)) {
          shown(e.whenTrue);
          shown(e.whenFalse);
        } else if (ts.isBinaryExpression(e) && (e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken || e.operatorToken.kind === ts.SyntaxKind.BarBarToken || e.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)) shown(e.right);
      };
      shown(node.expression);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

const ROOT = join(__dirname, "..");

/**
 * What stays in English by design (docs/i18n.md): After Dark (its checks read English), the admin pages (the owner's
 * own), the legal and policy pages (the English is the binding text), the API and the emails' landing pages, and the
 * share pictures.
 */
export const ENGLISH_ONLY = [
  /^app\/after-dark\//,
  /^app\/admin\//,
  /^app\/api\//,
  /^app\/(legal|terms|privacy|2257|content-policy|security|accessibility|cancel)\//,
  // The casting prize's rules (app/casting/rules): a policy page like the ones above.
  /^app\/casting\/rules\//,
  // The pages an email's link opens stay English, except the one a chat's link opens (app/email/open): whoever opens it
  // may never have read the site in English.
  /^app\/email\/(?!open\/)/,
  /opengraph-image\.tsx$/,
  /^app\/site-card\.tsx$/,
  /twitter-image\.tsx$/,
  // Routes answer machines (llms.txt, feeds); the sitemap, robots and the web app manifest have one language.
  /\/route\.tsx?$/,
  /^app\/(sitemap|robots|manifest)\.ts$/,
];

/**
 * Library files that hold a page's own words (2026-12-09): the FAQ's questions and answers, the alternatives pages, the
 * plan's and the shop's lines, the free tools' lists. Most of lib/ is prompts and data the AI reads, which stay English,
 * so a file joins this list when its words are a visitor's to read; it's then held to its count like a page. A sentence
 * only an agent or a log reads is marked `i18n-ok`.
 */
export const SHOWN_LIB = [
  "lib/faq.ts", "lib/alternatives.ts", "lib/alternative-apps.ts", "lib/companion-plan.ts", "lib/catalog.ts",
  "lib/tools.ts", "lib/oc-names.ts", "lib/oc-questions.ts", "lib/random-oc.ts", "lib/relationship-tropes.ts", "lib/chemistry-test.ts",
  // The chat's libraries (2026-12-29): what they refuse with, and the labels and notices they hand the page.
  "lib/bond.ts", "lib/character-question-fields.ts", "lib/character-questions.ts", "lib/companion.ts", "lib/companion-access.ts",
  "lib/companion-call-voice.ts", "lib/companion-extras.ts", "lib/companion-ideas.ts", "lib/companion-live.ts", "lib/companion-memory.ts",
  "lib/companion-message-delete.ts", "lib/companion-offers.ts", "lib/companion-picture.ts", "lib/companion-practice.ts",
  "lib/companion-relay.ts", "lib/companion-reports.ts", "lib/companion-shared.ts", "lib/companion-story.ts", "lib/companion-voice.ts",
  "lib/crisis.ts", "lib/discord-app.ts", "lib/help-lines.ts", "lib/hurt.ts", "lib/locked-picture.ts", "lib/redraw.ts", "lib/roleplay-check.ts",
  "lib/scene-opening.ts", "lib/step-in.ts", "lib/telegram.ts", "lib/text-me.ts", "lib/your-season.ts",
];

/** Every page and component a visitor can see (and SHOWN_LIB), as paths from the repo root. */
export function shownFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p)) out.push(relative(ROOT, p));
    }
  };
  walk(join(ROOT, "app"));
  out.push(...SHOWN_LIB);
  return out.filter((f) => !ENGLISH_ONLY.some((re) => re.test(f))).sort();
}

/** Each file's count of untranslated strings, the files with none left out. */
export function counts(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of shownFiles()) {
    const n = untranslated(join(ROOT, f)).length;
    if (n) out[f] = n;
  }
  return out;
}

export const BASELINE = join(ROOT, "tests/i18n-baseline.json");

if (process.argv[1]?.endsWith("i18n-untranslated.ts")) {
  if (process.argv[2] === "--baseline") {
    const c = counts();
    writeFileSync(BASELINE, `${JSON.stringify(c, null, 2)}\n`);
    console.log(`${Object.values(c).reduce((a, b) => a + b, 0)} untranslated strings in ${Object.keys(c).length} files`);
  } else {
    const found = process.argv.slice(2).flatMap((f) => untranslated(f));
    for (const u of found) console.log(`${u.file}:${u.line}  ${u.text}`);
    console.log(`${found.length} untranslated`);
  }
}
