#!/usr/bin/env bash
# Sends the newest backup archive to Cloudflare R2, encrypted before it leaves the server.
# Set up once with: offsite-r2.sh setup   (asks for the R2 keys; they stay on this server)
set -euo pipefail
umask 077
SRC=${BACKUP_DIR:-/root/backups}
CONF=${RCLONE_R2_CONF:-/root/.config/tandemsync/r2.conf}
KEEP=${KEEP:-14}
r() { rclone --config "$CONF" "$@"; }

setup() {
  command -v rclone >/dev/null || { echo "install rclone first"; exit 1; }
  read -rp "R2 Account ID: " account
  read -rp "Bucket name: " bucket
  read -rp "Access Key ID: " key
  read -rsp "Secret Access Key: " secret; echo
  [ "$account" != "$key" ] || { echo "The Account ID and the Access Key ID are different things. The Account ID is in the dashboard address: dash.cloudflare.com/<account-id>/r2"; exit 1; }
  read -rsp "Encryption password (keep it in your password manager, without it the backup is unreadable): " pass; echo
  read -rsp "Repeat it: " again; echo
  [ "$pass" = "$again" ] && [ ${#pass} -ge 12 ] || { echo "passwords differ or are shorter than 12 characters"; exit 1; }
  mkdir -p "$(dirname "$CONF")"
  cat > "$CONF" <<EOF
[r2]
type = s3
provider = Cloudflare
access_key_id = $key
secret_access_key = $secret
endpoint = https://$account.r2.cloudflarestorage.com
no_check_bucket = true

[offsite]
type = crypt
remote = r2:$bucket/backup
password = $(printf '%s' "$pass" | rclone obscure -)
EOF
  send
  test_restore
  # run after the daily backup, when there is one managed by systemd
  local unit=${BACKUP_UNIT:-manush-backup.service}
  if systemctl cat "$unit" >/dev/null 2>&1; then
    mkdir -p "/etc/systemd/system/$unit.d"
    printf '[Service]\nExecStartPost=-%s send\n' "$(realpath "$0")" > "/etc/systemd/system/$unit.d/offsite.conf"
    systemctl daemon-reload
    echo "scheduled after $unit"
  else
    echo "schedule '$(realpath "$0") send' once a day (cron or a systemd timer)"
  fi
}

latest() { ls -1t "$SRC"/*.tar 2>/dev/null | head -1; }

send() {
  local f; f=$(latest); [ -n "$f" ] || { echo "no archive in $SRC"; exit 1; }
  r copy "$f" offsite:
  r lsf offsite: --files-only | sort -r | tail -n +$((KEEP + 1)) | while read -r old; do r deletefile "offsite:$old"; done
  echo "sent $(basename "$f")"
}

# Downloads what was sent and compares it with the original.
test_restore() {
  local f t; f=$(latest); t=$(mktemp -d); 
  r copy "offsite:$(basename "$f")" "$t"
  if cmp -s "$f" "$t/$(basename "$f")"; then echo "restore test: identical"; else echo "restore test: FAILED"; rm -r "$t"; exit 1; fi
  rm -r "$t"
}

case "${1:-send}" in
  setup) setup ;;
  send) send ;;
  test) test_restore ;;
  *) echo "usage: $0 [setup|send|test]"; exit 2 ;;
esac
