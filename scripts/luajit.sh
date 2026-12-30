#!/usr/bin/env bash
# Builds the LuaJIT that goes inside the packages. Path of Building needs one from 2025 or later.
set -euo pipefail
commit=b82d612fe6d4d9901e63cb9fb9d7ddd201b03180
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
git clone --quiet https://github.com/LuaJIT/LuaJIT "$work/luajit"
git -C "$work/luajit" checkout --quiet "$commit"
[ "$(uname)" = Darwin ] && export MACOSX_DEPLOYMENT_TARGET=11.0
make -C "$work/luajit" -j BUILDMODE=static > /dev/null
mkdir -p vendor/luajit
for name in luajit luajit.exe; do [ -f "$work/luajit/src/$name" ] && cp "$work/luajit/src/$name" vendor/luajit/; done
cp "$work/luajit/COPYRIGHT" vendor/luajit/
./vendor/luajit/luajit* -v
