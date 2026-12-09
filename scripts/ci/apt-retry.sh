#!/usr/bin/env bash
# Runs an apt-backed install step, retrying when the runner's Ubuntu mirror hands back an incomplete package index.
#
# Why (2026-12-09): on ubuntu-latest (ubuntu-26.04 image) about one CI job in ten failed in setup with
# "E: Package 'zsh' has no installation candidate" (and "fonts-freefont-ttf" in playwright's --with-deps), while the
# other shards of the same run, on the same image, installed it fine. apt-get update exits 0 when some index files fail
# to download (a warning, hidden by -qq), so the install that follows sees no package at all. A retry with fresh lists
# installs it; a step that keeps failing still fails the job after the last try.
#
# Usage: bash scripts/ci/apt-retry.sh <command...>   (the command does its own apt-get update + install)
set -uo pipefail
tries=${APT_RETRY_TRIES:-4}
# The runner's Microsoft source answers 403 at times, which fails apt-get update before anything installs (2026-11-27).
sudo rm -f /etc/apt/sources.list.d/microsoft-prod.list /etc/apt/sources.list.d/microsoft-prod.sources
for i in $(seq 1 "$tries"); do
  if "$@"; then exit 0; fi
  if [ "$i" -lt "$tries" ]; then
    echo "::warning::apt step failed (try $i of $tries); clearing the package lists and retrying in $((i * 10)) s"
    sudo rm -rf /var/lib/apt/lists/*
    sleep $((i * 10))
  fi
done
echo "::error::apt step failed $tries times: $*"
exit 1
