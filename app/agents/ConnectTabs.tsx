"use client";

import { useRef, useState, type KeyboardEvent } from "react";

export type ConnectTab = { key: string; tab: string; label: string; code: string };

/**
 * The ways to connect, as one code block with tabs. The server renders it settled, the tab row and the first panel
 * showing, so nothing moves when it hydrates (it used to draw all four panels first, then fold them away). Every panel
 * is still in the page for crawlers, and readers without JS get all four with their labels (the <noscript> rules).
 */
export default function ConnectTabs({ tabs }: { tabs: ConnectTab[] }) {
  const [active, setActive] = useState(tabs[0]?.key ?? "");
  const [copied, setCopied] = useState<string | null>(null);
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  function onKey(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = tabs[(i + step + tabs.length) % tabs.length];
    setActive(next.key);
    refs.current[next.key]?.focus();
  }

  async function copy(t: ConnectTab) {
    try {
      await navigator.clipboard?.writeText(t.code);
      setCopied(t.key);
    } catch {
      setCopied(null); // the text is selectable in the block either way
    }
  }

  return (
    <div className="connect-tabs is-ready">
      <noscript>
        <style>{NO_SCRIPT}</style>
      </noscript>
      <div className="tabs" role="tablist" aria-label="How to connect">
        {tabs.map((t, i) => (
          <button
            key={t.key}
            ref={(el) => {
              refs.current[t.key] = el;
            }}
            type="button"
            role="tab"
            id={`connect-tab-${t.key}`}
            aria-selected={active === t.key}
            aria-controls={`connect-panel-${t.key}`}
            tabIndex={active === t.key ? 0 : -1}
            onClick={() => setActive(t.key)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {t.tab}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div
          key={t.key}
          id={`connect-panel-${t.key}`}
          className="connect-panel"
          role="tabpanel"
          aria-labelledby={`connect-tab-${t.key}`}
          hidden={active !== t.key}
        >
          <p className="code-label">{t.label}</p>
          <div className="connect-code">
            <pre className="code-block" tabIndex={0}>
              <code>{t.code}</code>
            </pre>
            <button type="button" className="secondary connect-copy" onClick={() => copy(t)}>
              {copied === t.key ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Without JS the tabs can't switch: every panel shows, each under its own label, and the tab row and copy buttons go. */
const NO_SCRIPT =
  ".connect-tabs .tabs, .connect-tabs .connect-copy { display: none !important; } .connect-tabs .connect-panel[hidden] { display: block !important; } .connect-tabs.is-ready .code-label { display: block !important; }";
