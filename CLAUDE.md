# Cerbère

Commands and inner workings: see [DEVELOPMENT.md](DEVELOPMENT.md). Installation: see the [README](README.md).

## Conventions

- Everything is in English: interface, alerts, emails and documentation. Dates and numbers use the `en-GB` format.
- Cerbère is installed by other people on their own servers: no server name, domain or path specific to one installation in the code or the documentation (use `example.com`).
- No comments in the code, no dependency other than `pg`, neither on the server nor in the page.
- Text coming from the data (paths, referrers, SQL queries) is inserted with `textContent`, never `innerHTML`.
- Charts: palette and rules of `public/style.css` (series colors in the order `--series-1`, `--series-2`, `--series-3`, state colors reserved for states), a single axis per chart, a legend from two series.

## Pitfalls

- The collector reads `/proc`: it only runs on Linux. Locally, only the tests (`run test`) run.
- `deploy/install-nginx.sh` must stay idempotent and leave existing wiring alone: it skips the log format if `log_format cerbere` already exists anywhere under `/etc/nginx`, a site whose file already includes a `cerbere.conf`, and the dashboard's site if its file exists. Installations wired by hand keep working.
- The indicator thresholds live in `public/levels.js`, imported both by the page and by the alerts (`src/alerts.js`): changing a threshold changes both.
- Alerts count consecutive minutes in memory: restarting Cerbère resets the counters, but open incidents stay in the `incidents` table. Certificates are checked once an hour, on `127.0.0.1:443`.
- Emails (SMTP over implicit TLS, `src/mail.js`) and web notifications (RFC 8291 encryption and VAPID, `src/push.js`) are written without any dependency. The VAPID keys are generated at first start, in the `settings` table: changing them unsubscribes every browser.
- The path sent by Nginx is `$request_uri` (with the query string), not `$uri`, which `try_files` rewrites to `/index.html`; `src/traffic.js` strips the query string.
