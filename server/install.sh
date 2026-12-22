#!/usr/bin/env bash
# Sets up the TandemSync server on a VPS with Docker.
#   ./install.sh                      asks what it needs
#   ./install.sh sync.example.com     same, with the domain already given
# Run it again after "git pull" to update: your .env and data are kept.
set -euo pipefail
cd "$(dirname "$0")"

fail() { echo "error: $*" >&2; exit 1; }
command -v docker >/dev/null || fail "Docker is not installed. See https://docs.docker.com/engine/install/"
docker compose version >/dev/null 2>&1 || fail "the Docker Compose plugin is missing."
docker info >/dev/null 2>&1 || fail "cannot talk to Docker. Run with sudo, or add your user to the docker group."

if [ ! -f .env ]; then
  domain="${1:-}"
  [ -n "$domain" ] || read -rp "Domain that points to this server (e.g. sync.example.com): " domain
  domain="${domain#http://}"; domain="${domain#https://}"; domain="${domain%/}"
  [[ "$domain" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || fail "\"$domain\" does not look like a domain."

  getent ahosts "$domain" >/dev/null 2>&1 || echo "warning: $domain does not resolve yet. Create the DNS record pointing to this server."

  used() { command -v ss >/dev/null && ss -ltnH 2>/dev/null | awk '{print $4}' | grep -Eq "(:|\])$1\$"; }
  port=8080
  while used "$port"; do port=$((port + 1)); done

  profile=https
  if used 80 || used 443; then
    echo "Ports 80 or 443 are already in use, so another web server is running."
    echo "TandemSync will listen on 127.0.0.1:$port; point that server at it (WebSocket included)."
    profile=
  fi

  password="$(head -c 18 /dev/urandom | base64 | tr '+/' '-_')"
  (umask 077; cat > .env <<EOF
PUBLIC_URL=https://$domain
DOMAIN=$domain
ADMIN_PASSWORD=$password
COMPOSE_PROFILES=$profile
PORT=$port
EOF
  )
  new=1
fi

docker compose up -d --build

echo -n "Waiting for the server"
for _ in $(seq 30); do
  if docker compose exec -T tandemsync wget -qO- http://127.0.0.1:8080/health >/dev/null 2>&1; then ok=1; break; fi
  echo -n .; sleep 2
done
echo
[ -n "${ok:-}" ] || fail "the server did not answer. Check: docker compose logs tandemsync"

url="$(sed -n 's/^PUBLIC_URL=//p' .env)"
echo "TandemSync is running."
if grep -q '^COMPOSE_PROFILES=https' .env && command -v curl >/dev/null; then
  echo -n "Checking HTTPS (the first certificate can take a minute)"
  for _ in $(seq 30); do
    if curl -fsS --max-time 5 "$url/health" >/dev/null 2>&1; then https=1; break; fi
    echo -n .; sleep 2
  done
  echo
  if [ -n "${https:-}" ]; then
    echo "  HTTPS is working."
  else
    echo "  warning: $url did not answer yet. Check that the domain points to this server,"
    echo "  that ports 80 and 443 are open in the provider's firewall, and: docker compose logs caddy"
  fi
fi
echo "  Management screen: $url/admin"
if [ -n "${new:-}" ]; then
  echo "  Temporary password (sign in with your e-mail): $(sed -n 's/^ADMIN_PASSWORD=//p' .env)"
fi
echo "  The password is also in $(pwd)/.env"
