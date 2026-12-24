#!/bin/sh
# Says which version of the catalogue this checkout is: "v1.0.0-3-gabc1234" is three commits past the
# nearest version tag, "abc1234" a commit with no version tag. Fails without git or a repository.
# The build (vite.config.ts), the smoke test and the release steps all ask here.
set -eu
root=$(CDPATH= cd "$(dirname "$0")/.." && pwd -P)
# The ceiling keeps git from answering for another repository that this folder lies in.
GIT_CEILING_DIRECTORIES=$(dirname "$root")
export GIT_CEILING_DIRECTORIES
# Only `v` and three numbers is a version: nothing but digits and dots after the v, and no third dot.
exec git -C "$root" describe --tags --long --always --abbrev=7 \
  --match='v[0-9]*.[0-9]*.[0-9]*' --exclude='*[!v0-9.]*' --exclude='?*v*' --exclude='*.*.*.*'
