#!/usr/bin/env bash
set -euo pipefail

log=$(mktemp -d "${OBSERVE_E2E_LOG_DIR:?Set the hosted E2E log directory.}/$(date -u +%Y%m%dT%H%M%SZ).XXXXXX")
{
  printf '$ eas'
  printf ' %q' "$@"
  printf '\n'
} > "$log/command.txt"

status=0
eas "$@" > "$log/stdout.txt" 2> "$log/stderr.txt" || status=$?
printf '%s\n' "$status" > "$log/exit-code.txt"
cat "$log/stdout.txt"
cat "$log/stderr.txt" >&2
exit "$status"
