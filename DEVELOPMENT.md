# Development

Installing Cerbère on a server is described in the [README](README.md).

## Stack

- **Node 24**, no framework: a single process (`src/index.js`) collects the figures, watches for problems and serves the dashboard.
- **Postgres** stores the figures; `pg` is the only dependency.
- The dashboard is plain HTML, CSS and JavaScript (`public/`), with hand-made SVG charts (`public/chart.js`).

## How it works

- Every minute, the collector (`src/collector.js`) samples the system (`/proc`, `src/system.js`) and Postgres (`src/postgres.js`), then rolls the figures up per hour.
- Nginx sends every request of the followed sites over local UDP (syslog, port 5140), in the `cerbere` JSON log format (`deploy/nginx/`). `src/traffic.js` aggregates them per minute: requests per status family, page views, bots, visitors (fingerprint salted every day), response times, pages and referrers.
- Retention: per-minute figures 8 days, per-hour figures forever, visitor fingerprints 2 days, pages and referrers 90 days, resolved incidents 1 year.
- Query statistics come from the `pg_stat_statements` extension.
- After each sample, `src/alerts.js` evaluates the problems to watch, opens and resolves incidents (`incidents` table) and notifies through `src/mail.js` (SMTP) and `src/push.js` (Web Push).

## Working locally

The collector reads `/proc`, so Cerbère only runs on Linux. On another system, only the unit tests run.

## Commands

The `deploy`, `nginx`, `status` and `logs` tasks act on a server already installed as described in the README. They need its SSH address in `CERBERE_HOST`, either in the environment or in a `.env` file at the root of the project (ignored by Git):

```sh
CERBERE_HOST=root@my-server
```

| Command | Role |
| --- | --- |
| `run test` | unit tests |
| `run deploy` | sends the code to the server and restarts the service |
| `run nginx` | runs `deploy/install-nginx.sh` on the server |
| `run status` | state of the service |
| `run logs` | follows the logs of the service |
