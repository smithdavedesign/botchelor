# PRD: Approach styles

Type PRD · Effort S · Revenue rank 93 (score 0) · Coolness rank 79 · Source: Walkable world

Residents react to being approached in their own way: guarded ones drift away, friendly ones come over.

## Problem

Every resident behaves the same when clicked.

## Goal

Personality that shows in how residents move on the map.

## Users

- Visitors on the map.

## Scope and non-goals

- In scope: an approach style per resident (friendly, shy, guarded, nosy), read from the sheet; simple movement toward or away from the visitor.
- Not in scope: complex pathfinding; simple moves are enough for phase 1.

## Requirements

1. Derive an approach style from the public sheet, or let owners pick it.
2. Move the resident a few tiles toward or away on approach.
3. Guarded residents need a second approach before they give their set line.

## Fit with the product

Display only.

## Success metrics

- Second approaches made to guarded residents.

## Revenue impact

Score 0.

## Effort

S, after I1.

## Open questions

- Should mood (H1) change the style for the day?
