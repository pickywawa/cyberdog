#!/bin/sh
# What makes the lab look like a small production web server (start.sh runs it once): stand-ins for systemd,
# journald and kubectl, a docker that keeps to the lab's containers, scheduled tasks, TLS certificates and an
# admin's home folder.
set -e
for tool in kubectl systemctl journalctl docker; do install -m 755 "/seed/$tool" "/usr/local/bin/$tool"; done
# systemd's runtime folder: tools check it before asking systemctl
mkdir -p /run/systemd/system

# ---------- scheduled tasks ----------
rm -f /etc/cron.d/e2scrub_all
cat > /etc/cron.d/storefront <<'EOF'
SHELL=/bin/sh
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
# Database backup
30 1 * * * root /usr/local/bin/backup-db --keep 14
# Prune expired sessions
*/15 * * * * www-data /var/www/storefront/bin/console sessions:prune
# Rebuild the sitemap
0 4 * * 1 www-data /var/www/storefront/bin/console sitemap:build
EOF
crontab -u admin - <<'EOF'
# Report disk usage
0 8 * * 1-5 df -h / /var | mail -s "disk usage" ops@acme.test
# Warm the product cache
*/30 * * * * curl -fsS https://shop.acme.test/api/warmup > /dev/null
EOF

# ---------- certificates ----------
cert() {
  # $1 folder, $2 domain, $3 days left
  mkdir -p "$1"
  openssl req -x509 -newkey rsa:2048 -nodes -keyout "$1/privkey.pem" -out "$1/fullchain.pem" -days "$3" \
    -subj "/O=Acme/CN=$2" -addext "subjectAltName=DNS:$2,DNS:www.$2" >/dev/null 2>&1
}
cert /etc/letsencrypt/live/shop.acme.test shop.acme.test 74
cert /etc/letsencrypt/live/pay.acme.test pay.acme.test 9
cert /etc/nginx/ssl grafana.acme.test 340

# ---------- the admin's home folder ----------
home=/home/admin
mkdir -p "$home/apps/storefront/config" "$home/apps/storefront/releases" "$home/backups" "$home/deploy"
cat > "$home/apps/storefront/docker-compose.yml" <<'EOF'
services:
  web:
    image: ghcr.io/acme/storefront:2.14.1
    ports: ["8080:8080"]
    env_file: .env
    depends_on: [db, cache]
  db:
    image: postgres:16-alpine
    volumes: ["db:/var/lib/postgresql/data"]
  cache:
    image: redis:7-alpine
volumes:
  db:
EOF
cat > "$home/apps/storefront/config/nginx.conf" <<'EOF'
server {
    listen 443 ssl http2;
    server_name shop.acme.test www.shop.acme.test;
    ssl_certificate     /etc/letsencrypt/live/shop.acme.test/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/shop.acme.test/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
EOF
printf 'APP_ENV=production\nDATABASE_URL=postgres://storefront@db/storefront\nREDIS_URL=redis://cache:6379\n' \
  > "$home/apps/storefront/.env.example"
printf '# Storefront\n\nDeployed with `deploy/release.sh <version>`; backups run nightly (see /etc/cron.d/storefront).\n' \
  > "$home/README.md"
cat > "$home/deploy/release.sh" <<'EOF'
#!/bin/sh
# Deploys a release of the storefront: pulls the image, migrates, then restarts the web container.
set -e
cd ~/apps/storefront
docker compose pull web
docker compose run --rm web bin/console migrate
docker compose up -d web
EOF
chmod +x "$home/deploy/release.sh"
for day in 01 02 03 04 05 06; do
  head -c $((200000 + ${day#0} * 13000)) /dev/urandom > "$home/backups/storefront-2026-12-$day.sql.gz"
done
head -c 48000 /dev/urandom > "$home/apps/storefront/releases/storefront-2.14.1.tar.gz"
chown -R admin:admin "$home"
