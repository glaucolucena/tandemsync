#!/usr/bin/env bash
# Installs or updates the TandemSync server on a Linux VPS with one command:
#   curl -fsSL https://raw.githubusercontent.com/glaucolucena/tandemsync/main/server/get.sh | sudo bash -s -- sync.example.com
# Installs Docker when it is missing, puts the server in /opt/tandemsync and starts it.
# Running it again updates the code and keeps .env and the data.
set -euo pipefail

fail() { echo "error: $*" >&2; exit 1; }

# Everything runs from main, so a half-downloaded script does nothing.
main() {
  local dir="${TANDEMSYNC_DIR:-/opt/tandemsync}"
  local source="${TANDEMSYNC_SOURCE:-https://github.com/glaucolucena/tandemsync/archive/refs/heads/main.tar.gz}"

  [ "$(uname -s)" = Linux ] || fail "this installer is for Linux servers."
  [ "$(id -u)" = 0 ] || fail "run it as root: put sudo before bash."
  command -v curl >/dev/null || fail "curl is missing."
  command -v tar >/dev/null || fail "tar is missing."

  if ! command -v docker >/dev/null; then
    echo "Docker is not installed. Installing it with Docker's official script (get.docker.com)..."
    curl -fsSL https://get.docker.com | sh || fail "Docker could not be installed. See https://docs.docker.com/engine/install/"
  fi
  if ! docker info >/dev/null 2>&1; then
    systemctl enable --now docker >/dev/null 2>&1 || service docker start >/dev/null 2>&1 || true
    for _ in $(seq 30); do docker info >/dev/null 2>&1 && break; sleep 1; done
    docker info >/dev/null 2>&1 || fail "Docker is installed but not running."
  fi
  docker compose version >/dev/null 2>&1 || fail "the Docker Compose plugin is missing (package docker-compose-plugin)."

  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  echo "Downloading TandemSync..."
  if [ -f "$source" ]; then cp "$source" "$tmp/src.tar.gz"; else curl -fsSL -o "$tmp/src.tar.gz" "$source" || fail "download failed: $source"; fi
  mkdir "$tmp/src"
  tar -xzf "$tmp/src.tar.gz" -C "$tmp/src" --strip-components=1
  [ -f "$tmp/src/server/install.sh" ] || fail "the download does not contain the server."

  # .env and docker-compose.override.yml are not in the download, so they stay.
  mkdir -p "$dir"
  cp -R "$tmp/src/server/." "$dir/"
  echo "Server files are in $dir"
  cd "$dir"

  # With "curl | bash" the keyboard is not stdin, so questions read from the terminal.
  if [ $# -eq 0 ] && [ ! -f .env ]; then
    (: </dev/tty) 2>/dev/null || fail "give the domain: ... | sudo bash -s -- sync.example.com"
    bash install.sh </dev/tty
  else
    bash install.sh "$@" </dev/null
  fi
}

main "$@"
