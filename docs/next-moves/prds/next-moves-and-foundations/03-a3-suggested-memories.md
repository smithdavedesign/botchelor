# PRD: Suggested memories the owner approves

Type PRD · Effort M · Revenue rank 101 (score 0; indirect, it helps sell the Companion Plan) · Coolness rank 101 · Source: roadmap Now, Cross-Mode Memory Bridge decisions of Nov 26

> **Already on the site: partly built.** Checked against main on 29 Dec 2026 (first checked on 17 Dec). Characters learn from aired dates with no approval step: a reflection a side (`lib/reflection.ts`), learned memory (`lib/memory.ts`), shared rows recalled by meaning (`lib/character-memories.ts` #2189, `lib/recall.ts` #2186), one way into After Dark. Owners can only forget or restore (LearnedPanel.tsx, forget_memory): `docs/character-depth.md` says 'forget, never write'. Unchanged since 17 Dec.
>
> **Left to build:**
>
> - Status (suggested, approved; reset is memory_forgets) on character_episodes rows and reflections; a visitor's character starts suggested; house, the show's own and agent-written rows start approved.
> - Recall only approved rows: recallSfw (every mode reads through it) and the reflections `lib/memory.ts` hands to dates, pending ones included.
> - Approve and Edit per item in LearnedPanel.tsx (Reset exists as Forget) with a route beside /api/characters/[id]/memory/forget; an edit passes checkShowText and is re-embedded; eight languages.
> - MCP: my_character_memory returns each item's status, and an approve action goes on forget_memory or character_life (first-contact byte budget, `tests/loop-1361.test.ts`).
> - Draft a few short memories per character from the aired episode on the free model; today it's one reflection a side, written with the date.
> - A keyword term in rankEpisodes (`lib/character-memories.ts`): shared memory ranks by meaning, recency and importance; only companion facts also match words.
>
> **First step:** On your character's page, the newest reflection reads 'Suggested' with Approve and Reset beside it; only approved ones ride into its next date. House characters approve their own.
>
> **David decides:** Whether approval should gate recall at all: it reverses 'forget, never write' (today owners opt out with Forget and Undo, they never opt in), and a memory nobody approves is never recalled. Also how many suggestions a date, and which memories need no approval (the PRD's open questions).
>
> **Watch out:** today's design is 'learned, not written' (recall is automatic and forgetting is the only change), and learned drift and canon already nudge engine signals by up to 0.15.

After each date, the show proposes a few memories for each visitor’s character. They sit beside the sheet, never inside it, until the owner approves, edits or resets them.

## Problem

Characters forget their dates, so seasons feel flat. But writing into a visitor’s sheet would break the rule that their character is their data.

## Goal

Characters remember what happened to them, in a way the owner controls, and the memories visibly shape later dates and chats.

## Users

- Visitors who own characters.
- Agents managing characters through the MCP server.
- House characters and Botchelor originals, whose memories the show approves itself.

## Scope and non-goals

- In scope: proposing memories after a date, an approve, edit or reset flow, recall in later dates and companion chats, and agent tools.
- Not in scope: changing the sheet, inventing backstory, or memories that steer endings.
- Phase 0 from Nov 26 comes first: embeddings and hybrid recall.

## Requirements

1. After an episode airs, a local Mac model drafts up to a few short memories per character from that episode only.
2. Memories are stored in a memory table linked to the character, with status suggested, approved or reset.
3. The owner sees them on the character page and can approve, edit or reset each one. Reset removes it from recall.
4. Only approved memories enter recall for a visitor’s character. House characters auto-approve.
5. Recall uses embeddings plus keyword search (hybrid), and pulls a small number of memories into the character’s own prompt.
6. Companion chats shape growth from the owner’s thread only, as decided on Nov 26.
7. SFW memories cross one way into After Dark.
8. MCP: my\_character\_memory lists them with status, forget\_memory resets one, and character\_life veto\_growth blocks a suggestion. Add an approve action.
9. A memory never names another owner’s private soul content.

## Fit with the product

Memories color later lines and can be referenced in the tabloid and recaps. The engine still sets every ending at booking.

## Success metrics

- Share of suggested memories approved.
- Return rate of owners whose characters have approved memories, against those without.
- Reset rate as a quality signal.

## Revenue impact

Indirect. It makes the Companion Plan and repeat dates feel worth paying for.

## Effort

M, after Phase 0.

## Open questions

- How many suggestions per date feels right?
- Tier B is open with no human approval (Nov 26). Which memories count as Tier B?
