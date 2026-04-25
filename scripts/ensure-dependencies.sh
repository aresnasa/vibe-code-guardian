#!/bin/bash

set -e

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_ROOT"

log_info() { echo "[deps] $1"; }
log_error() { echo "[deps] ERROR: $1" >&2; }

if [ "${VIBE_GUARDIAN_SKIP_INSTALL:-false}" = "true" ]; then
    log_info "Skipping dependency install because VIBE_GUARDIAN_SKIP_INSTALL=true"
    exit 0
fi

if ! command -v node >/dev/null 2>&1; then
    log_error "Node.js is required before dependencies can be installed."
    exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
    log_error "npm is required before dependencies can be installed."
    exit 1
fi

needs_install=false
reason=""

if [ ! -d "node_modules" ]; then
    needs_install=true
    reason="node_modules is missing"
elif [ ! -d "node_modules/simple-git" ]; then
    needs_install=true
    reason="runtime dependency simple-git is missing"
else
    for bin in tsc eslint esbuild npm-run-all vscode-test; do
        if [ ! -x "node_modules/.bin/${bin}" ]; then
            needs_install=true
            reason="local binary ${bin} is missing"
            break
        fi
    done
fi

if [ -f "node_modules/.package-lock.json" ] && [ "package.json" -nt "node_modules/.package-lock.json" ]; then
    needs_install=true
    reason="package.json changed after the last install"
fi

if [ "$needs_install" != "true" ]; then
    log_info "Dependencies are ready"
    exit 0
fi

log_info "Installing dependencies (${reason})"
npm install --no-audit --fund=false ${VIBE_GUARDIAN_NPM_INSTALL_ARGS:-}
log_info "Dependencies installed"