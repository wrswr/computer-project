#!/bin/sh
set -eu
cd /workspace
# Hash the manifest and lockfile directly. Startup can run this concurrently in
# several Compose services, so avoid spawning Node just to read a small file.
sha256sum package.json pnpm-lock.yaml | sha256sum | cut -d ' ' -f 1
