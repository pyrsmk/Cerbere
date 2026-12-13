# Cerbère

Cerbère is a lightweight dashboard for a single Linux server. It follows the health of the machine, its Postgres and the traffic of the sites it hosts, and alerts you when something goes wrong. Traffic is read from the Nginx logs on the server, so the visited pages carry no script at all.

## Features

- **System**: CPU, memory, swap, disk, network, load, and the state of your systemd services (active, since when, memory, restarts).
- **Postgres**: connections, transactions per second, cache hits, database sizes and the most expensive queries.
- **One tab per site**: active visitors over 5 minutes to spot traffic peaks, visitors per day, page views, requests and errors, response time, top pages and referrers. Bots are counted apart.
- On the System and Postgres tabs, the current indicators turn green, yellow or red:

  | Indicator | Yellow from | Red from |
  | --- | --- | --- |
  | CPU | 70% | 90% |
  | Memory, disk | 75% | 90% |
  | Swap | 25% | 50% |
  | Load, per core | 0.7 | 1 |
  | Connections, out of Postgres's maximum | 50% | 80% |
  | Transactions | 100/s | 500/s |
  | Cache hits | below 99% | below 95% |
  | Database size, out of Postgres's cache | 50% | 100% |

- **Alerts** by web notification and email, when a problem appears and again when it is over:
  - a service down, or restarting more than 3 times in 5 minutes, for 2 minutes;
  - an indicator in the red for 5 minutes: CPU, memory, swap, disk, load, Postgres connections or cache hits;
  - a site answering more than 5% of its requests with server errors over 5 minutes (5 errors at least);
  - an HTTPS certificate missing, or expiring in less than 14 days (checked every hour).
- Periods from 1 hour (the default) to 1 year, refreshed every minute, light or dark theme following the system.

Visitors are counted from the Nginx logs. Their IP address is never stored: it only feeds an anonymous fingerprint, salted with a value that changes every day.

## Requirements

- A Linux server with systemd (tested on Ubuntu 24.04).
- Node.js 24.
- PostgreSQL 13 or later, on the same server.
- Nginx in front of the sites to follow, with the Debian layout (`sites-available`, `sites-enabled`, `conf.d`, `snippets`).
- Certbot, to serve the dashboard over HTTPS: browsers only allow web notifications over HTTPS.
- A DNS record for the dashboard, for example `cerbere.example.com`, pointing to the server.

## Installation

All commands run as root on the server.

1. Get the code and its single dependency:

   ```sh
   git clone https://github.com/pyrsmk/Cerbere.git /opt/cerbere
   cd /opt/cerbere
   npm ci --omit=dev
   ```

2. Create the system user and its database. The `pg_monitor` role lets Cerbère read the statistics of every database:

   ```sh
   useradd --system --no-create-home --home-dir /opt/cerbere --shell /usr/sbin/nologin cerbere
   sudo -u postgres createuser cerbere
   sudo -u postgres psql -c "grant pg_monitor to cerbere"
   sudo -u postgres createdb -O cerbere cerbere
   ```

3. Optionally, enable query statistics to fill the "Most expensive queries" table. Add `shared_preload_libraries = 'pg_stat_statements'` to the Postgres configuration (for example in `/etc/postgresql/18/main/conf.d/statements.conf`), restart Postgres, then:

   ```sh
   sudo -u postgres psql -d cerbere -c "create extension pg_stat_statements"
   ```

4. Write the configuration, then fill it in (see [Configuration](#configuration)). It holds the SMTP password, so only root and Cerbère may read it:

   ```sh
   cp deploy/cerbere.env.example /etc/cerbere.env
   chown root:cerbere /etc/cerbere.env
   chmod 640 /etc/cerbere.env
   ```

5. Start the service:

   ```sh
   cp deploy/cerbere.service /etc/systemd/system/
   systemctl daemon-reload
   systemctl enable --now cerbere
   ```

6. Wire Nginx:

   ```sh
   deploy/install-nginx.sh
   ```

   The script reads `/etc/cerbere.env`, then:
   - declares the `cerbere` log format in `conf.d`;
   - adds `include snippets/cerbere.conf;` under the `server_name` of every site listed in `SITES`, which sends their requests to Cerbère;
   - creates the dashboard's own site for the host of `PUBLIC_URL`, behind a password;
   - checks the configuration and reloads Nginx.

   It can run again at any time: what is already wired is left as is.

7. Serve the dashboard over HTTPS, then choose its user name and password:

   ```sh
   certbot --nginx -d cerbere.example.com
   printf "admin:%s\n" "$(openssl passwd -apr1)" > /etc/nginx/cerbere.htpasswd
   chown root:www-data /etc/nginx/cerbere.htpasswd
   chmod 640 /etc/nginx/cerbere.htpasswd
   ```

8. Open `PUBLIC_URL` in a browser and sign in. The first figures appear after a minute.

## Configuration

`/etc/cerbere.env` is read when the service starts: run `systemctl restart cerbere` after a change.

| Variable | Default | Role |
| --- | --- | --- |
| `PUBLIC_URL` | required | address of the dashboard, used for its Nginx site and in the alerts |
| `SITES` | none | hosts to follow, comma-separated, as written in their `server_name` |
| `SERVICES` | `nginx,postgresql` | systemd services to show and watch; a oneshot service, such as one started by a timer, only alerts when its last run failed |
| `TIME_ZONE` | `Europe/Paris` | time zone of the days in the charts |
| `PORT` | `3100` | local port of the dashboard |
| `SYSLOG_PORT` | `5140` | local UDP port receiving the Nginx logs |
| `DATABASE_URL` | the `cerbere` database, through the local socket | Postgres connection |
| `SMTP_HOST`, `SMTP_PORT` | `smtp.gmail.com`, `465` | mail server, over implicit TLS |
| `SMTP_USER`, `SMTP_PASSWORD` | none | account sending the alerts; without them, alerts only go out as web notifications |
| `ALERT_EMAIL` | `SMTP_USER` | recipient of the alerts |

With Gmail, `SMTP_PASSWORD` is an [app password](https://myaccount.google.com/apppasswords), not the password of the account.

To follow a new site, add it to `SITES`, restart the service, then run `deploy/install-nginx.sh` again.

## Usage

To receive alerts in a browser, click **Enable alerts** at the top right and allow notifications. The button then becomes **Test alerts**: it sends a test notification and a test email. Each browser has to be enabled once.

The tab and the period live in the address, so a tab can be bookmarked.

## Update

```sh
cd /opt/cerbere
git pull
npm ci --omit=dev
systemctl restart cerbere
```
