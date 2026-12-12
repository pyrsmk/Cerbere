#!/usr/bin/env bash
set -euo pipefail

TEMPLATES="$(cd "$(dirname "$0")/nginx" && pwd)"
ENV_FILE="${CERBERE_ENV:-/etc/cerbere.env}"
NGINX="${NGINX_DIR:-/etc/nginx}"

setting() { sed -n "s/^$1=//p" "$ENV_FILE" | tail -1; }

SITES="$(setting SITES | tr ',' ' ')"
URL="$(setting PUBLIC_URL)"
PORT="$(setting PORT)"
SYSLOG_PORT="$(setting SYSLOG_PORT)"
HOST="${URL#*://}"
HOST="${HOST%%[/:]*}"
[ -n "$HOST" ] || { echo "PUBLIC_URL is missing from $ENV_FILE" >&2; exit 1; }

if ! grep -rqs "log_format cerbere " "$NGINX"; then
  if ! grep -Eq '^[[:space:]]*include[[:space:]]+(/etc/nginx/)?conf\.d/\*\.conf;' "$NGINX/nginx.conf"; then
    echo "$NGINX/nginx.conf does not include conf.d/*.conf: copy $TEMPLATES/log-format.conf into its http block by hand, then run this script again." >&2
    exit 1
  fi
  install -m 644 "$TEMPLATES/log-format.conf" "$NGINX/conf.d/cerbere-log-format.conf"
fi

mkdir -p "$NGINX/snippets"
sed "s/SYSLOG_PORT/${SYSLOG_PORT:-5140}/" "$TEMPLATES/site-logging.conf" > "$NGINX/snippets/cerbere.conf"

for site in $SITES; do
  pattern="^([[:space:]]*)server_name[^;]*[[:space:]]${site//./\\.}([[:space:]]|;)"
  files="$(grep -lE "$pattern" "$NGINX"/sites-available/* || true)"
  [ -n "$files" ] || { echo "No server block for $site in $NGINX/sites-available." >&2; exit 1; }
  for file in $files; do
    grep -q 'cerbere\.conf;' "$file" || sed -i -E "s/$pattern.*/&\n\1include snippets\/cerbere.conf;/" "$file"
  done
done

vhost="$NGINX/sites-available/$HOST"
[ -f "$vhost" ] || sed -e "s/DASHBOARD_HOST/$HOST/g" -e "s/DASHBOARD_PORT/${PORT:-3100}/" "$TEMPLATES/dashboard.conf" > "$vhost"
ln -sf "$vhost" "$NGINX/sites-enabled/$HOST"

nginx -t
systemctl reload nginx
