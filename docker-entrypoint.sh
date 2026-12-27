#!/bin/sh
# Container entrypoint.
# Starts as root so it can fix ownership of the mounted data volume (Railway,
# Docker named volumes and bind mounts are often created owned by root), then
# drops privileges to the unprivileged "node" user before running the app.
set -e

DATA_DIR="${OPENAPPLY_DATA_DIR:-/app/data}"
RUN_USER="${OPENAPPLY_RUN_USER:-node}"

if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DATA_DIR/apply-shots"
  if ! chown -R "$RUN_USER:$RUN_USER" "$DATA_DIR" 2>/dev/null; then
    echo "warning: could not chown $DATA_DIR to $RUN_USER" >&2
  fi
  if command -v gosu >/dev/null 2>&1; then
    exec gosu "$RUN_USER" "$@"
  fi
  # No gosu (e.g. unusual base image): fall back to su.
  exec su -s /bin/sh "$RUN_USER" -c 'exec "$0" "$@"' "$@"
fi

exec "$@"
