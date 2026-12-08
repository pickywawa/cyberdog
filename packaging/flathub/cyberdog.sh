#!/bin/sh
# Electron's temporary files go to the app's own runtime folder; zypak provides the Chromium sandbox inside Flatpak
export TMPDIR="${XDG_RUNTIME_DIR}/app/${FLATPAK_ID}"
exec zypak-wrapper /app/cyberdog/cyberdog "$@"
