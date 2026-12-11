set -euo pipefail

SITES="$*"
cd /tmp/cerbere-nginx

install -m 644 cerbere_log_format.conf /etc/nginx/global.conf.d/cerbere_log_format.conf
install -m 644 cerbere.conf /etc/nginx/specific.conf.d/cerbere.conf
[ -f /etc/nginx/sites-available/cerbere.animi.st ] || install -m 644 cerbere.animi.st /etc/nginx/sites-available/cerbere.animi.st
ln -sf /etc/nginx/sites-available/cerbere.animi.st /etc/nginx/sites-enabled/cerbere.animi.st

grep -q cerbere_log_format /etc/nginx/nginx.conf ||
  sed -i 's|^\(\s*\)access_log /var/log/nginx/access.log main_ext;|&\n\1include global.conf.d/cerbere_log_format.conf;|' /etc/nginx/nginx.conf

for site in $SITES; do
  file="/etc/nginx/sites-available/$site"
  grep -q specific.conf.d/cerbere.conf "$file" ||
    sed -i "0,/^\(\s*\)server_name [^;]*;/s||&\n\1include specific.conf.d/cerbere.conf;|" "$file"
done

nginx -t
systemctl reload nginx
rm -rf /tmp/cerbere-nginx
