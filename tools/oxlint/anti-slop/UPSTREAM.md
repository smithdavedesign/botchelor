# anti-slop (vendored)

- Source: https://github.com/dmmulroy/anti-slop (MIT, see LICENSE here)
- Commit: 63dbb09 (2026-11-20), copied from `skills/install-anti-slop/assets/anti-slop/`
- Installed: the generic plugin only (`index.ts`, `rules/`, `shared/`, `vendor/eslint-stylistic/`). The Effect rule
  group is left out because Botchelor doesn't depend on `effect`.
- Wiring: `.oxlintrc.json` `jsPlugins`, with `@oxlint/plugins` pinned to the same version as `oxlint` (1.90.0).
- Deviation: every anti-slop rule starts at `warn`, not upstream's `error`, so CI stays green while we see how
  noisy each rule is on this codebase (2026-12-20). Promote a rule to `error` in `.oxlintrc.json` once its warnings
  are fixed, and note it in `GUARDRAILS.md`.
- This is our copy now: edit or add rules here. To pick up upstream changes, diff against the commit above.
