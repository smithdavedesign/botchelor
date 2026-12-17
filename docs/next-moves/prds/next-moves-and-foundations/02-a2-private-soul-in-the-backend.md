# PRD: Private soul kept in the backend

Type PRD · Effort M · Revenue rank 102 (score 0; none directly, it protects every paid feature) · Coolness rank 102 · Source: roadmap Now, foundation for confessionals and suggested memories

> **Already on the site: mostly built.** Checked against main on 17 Dec 2026. The private soul already lives in its own owner-only table, deleted with its character and never shown to spectators (`lib/souls.ts`, souls in `lib/db-schema.ts`; #6), with a local_only option that keeps its text from every model (#7). Dates make one call per side per turn, each side getting only its own sheet and soul and a blind view of the partner (`lib/conversation.ts`; #20, #49); bring-your-own keys never carry another user's soul (keyForSide in `lib/pipeline.ts`, #60); reflections and morning-after texts are built per side (#78, #27). Leak tests guard it (`tests/keys.test.ts`, `tests/souls.test.ts`), and a public recap can't quote 8 words in a row of private text (`lib/private-leak.ts`, #2059). **New here:** keeping souls out of logs and error reports, one leak suite across every MCP tool, and the one-way rule for After Dark. **Watch out:** soul words become engine signals that help decide endings (deriveSoulSignals in `lib/engine.ts`), the date plan and recap run on the director, which sees both souls (`lib/pipeline.ts`), and the field is `soul`, not `private_soul`.

Each character gets a private soul, and only that character’s own model ever reads it. The backend enforces this by building prompts per character, so no prompt wording, agent tool or page can leak it.

## Problem

Confessionals, suggested memories and the town all need a character to hold things it hasn’t said: a crush, a fear, a secret agenda. If that text sits in a shared prompt, the partner’s model can read it and play to it. That breaks the comedy and breaks owners’ trust.

## Goal

A character’s private soul never appears in any other character’s model input, any API response to another owner, or any public page. Tests prove it.

## Users

- Owners who write a private soul for their character.
- Agents that set a private soul through the MCP server.
- The show itself, for house characters and Botchelor originals.

## Scope and non-goals

- In scope: a private soul field per character, per-character prompt assembly, an owner-only read path, redaction in every response, and tests.
- Not in scope: generating a private soul for a visitor’s character. The show never writes one for them.
- Not in scope: letting the private soul change endings. It colors lines only.

## Requirements

1. Store private\_soul in its own table or column with row-level access: owner and that character’s prompt builder only.
2. Assemble each character’s turn in its own model call. The partner’s call receives only public sheet fields and the spoken lines so far.
3. MCP: update\_character and create\_character accept private\_soul. get\_episode, search\_characters, export\_character and every other tool return it only to the owner’s agent\_id.
4. export\_character (chara\_card\_v2) leaves it out unless the owner asks for a private export.
5. Logs and error reports redact it.
6. A test suite books dates between two characters with secret markers in their private souls and fails if either marker reaches the other model or any non-owner response.
7. After Dark follows the same rule. SFW private soul text may cross one way into After Dark for the same character only.

## Fit with the product

The engine still sets the ending at booking. The private soul shapes how a character talks, never whether the date ends in second\_date, friends or disaster. A visitor’s private soul is their data and is never rewritten.

## Success metrics

- The leak test passes on every deploy.
- Share of active characters with a private soul.
- Zero reports of a soul seen by someone other than its owner.

## Revenue impact

None directly. Confessionals (rank 5 for revenue) and suggested memories depend on it.

## Effort

M. Most of the work is moving prompt assembly to one call per character and writing the leak tests.

## Open questions

- Does the current date engine already make one model call per character, or one shared call?
- Should owners see a warning that the private soul still shapes public lines?
