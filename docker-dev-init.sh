#!/bin/sh
set -eu

cd /workspace
mkdir -p node_modules
if ! dependency_key="$(sh docker-deps-key.sh)"; then
  echo 'Could not calculate the installed dependency key.' >&2
  exit 1
fi
marker="node_modules/.pc-world-deps-key"
installed_key=""

# All Compose services share these volumes; serialize the first install and lockfile refresh.
lock_dir="/pnpm/store/.pc-world-deps-install.lock"
until mkdir "$lock_dir" 2>/dev/null; do
  sleep 0.2
done
trap 'rmdir "$lock_dir" 2>/dev/null || true' EXIT HUP INT TERM

if [ -f "$marker" ]; then
  installed_key="$(cat "$marker")"
fi

if [ "$dependency_key" != "$installed_key" ]; then
  CI=true pnpm install --frozen-lockfile --config.confirmModulesPurge=false --store-dir /pnpm/store --child-concurrency 1 --network-concurrency 4 --package-import-method copy
  printf '%s' "$dependency_key" > "$marker"
fi

rmdir "$lock_dir"
trap - EXIT HUP INT TERM
exec "$@"
