# PRD: Suggested memories the owner approves

Type PRD · Effort M · Revenue rank 101 (score 0; indirect, it helps sell the Companion Plan) · Coolness rank 101 · Source: roadmap Now, Cross-Mode Memory Bridge decisions of Nov 26

> **Already on the site: mostly built.** Checked against main on 17 Dec 2026. Learned memory (likes, turn-offs, lines, reflections, an arc and a small drift of engine signals) is recomputed when a date airs, for the owner and the character only (`lib/memory.ts`, #39). Each side writes a reflection (`lib/reflection.ts`, #78), and owners see 'what it has learned' and can forget or restore items (`app/characters/[id]/LearnedPanel.tsx`, MCP forget_memory; #88). Cross-mode memory shipped on 26 and 27 Nov: recall by meaning (`lib/recall.ts`, #2186), shared memory with SFW and adult rooms (`lib/character-memories.ts`, #2189; read in dates, texts and After Dark, #2191), the life record (#2193), and goals with weekly trait growth the owner can veto, never written into the sheet (`lib/life-days.ts`, #2195). **New here:** a suggested/approved status and an approve-or-edit step before a memory is recalled. **Watch out:** today's design is 'learned, not written' (recall is automatic and forgetting is the only change), and learned drift and canon already nudge engine signals by up to 0.15.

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
