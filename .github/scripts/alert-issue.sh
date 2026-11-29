#!/usr/bin/env bash
# Usage: .github/scripts/alert-issue.sh open|close "<title>" "<body>"
# One GitHub issue per alarm, found by its exact title, so a failure that repeats adds a comment instead of a new issue
# and a pass closes it. GitHub emails the repo owner about each new issue and comment, which is the alert: until
# 2026-11-28 a red main or a broken live page reached nobody (no Discord webhook lives in Actions, and none is needed).
# Needs GH_TOKEN (the workflow's GITHUB_TOKEN with `issues: write`) and GITHUB_REPOSITORY.
set -euo pipefail
mode=$1 title=$2 body=${3:-}
num=$(gh issue list --repo "$GITHUB_REPOSITORY" --state open --search "in:title \"$title\"" --json number,title \
  --jq "map(select(.title == \"$title\")) | .[0].number // empty")
if [ "$mode" = open ]; then
  if [ -n "$num" ]; then gh issue comment "$num" --repo "$GITHUB_REPOSITORY" --body "$body"
  else gh issue create --repo "$GITHUB_REPOSITORY" --title "$title" --body "$body"; fi
elif [ -n "$num" ]; then
  gh issue close "$num" --repo "$GITHUB_REPOSITORY" --comment "${body:-Passing again.}"
fi
