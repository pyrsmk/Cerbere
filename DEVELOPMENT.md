# Développement

## Stack

- **Node 24**, sans framework : un seul processus (`src/index.js`) collecte les mesures et sert la page.
- **Postgres** (base `cerbere` sur hadès) pour les mesures ; seule dépendance : `pg`.
- Page en HTML, CSS et JavaScript natifs (`public/`), graphiques en SVG faits main (`public/chart.js`).

## Fonctionnement

- Chaque minute, le collecteur (`src/collector.js`) relève le système (`/proc`, `src/system.js`) et Postgres (`src/postgres.js`), puis consolide les mesures par heure.
- Nginx envoie chaque requête des sites suivis en UDP local (syslog, port 5140), au format JSON `cerbere` (`hades/nginx/`). `src/traffic.js` les agrège à la minute : requêtes par famille de statut, pages chargées, robots, visiteurs (empreinte salée chaque jour), temps de réponse, pages et sites référents.
- Rétention : mesures à la minute 8 jours, à l'heure sans limite, empreintes de visiteurs 2 jours, pages et référents 90 jours.
- Les statistiques de requêtes viennent de l'extension `pg_stat_statements`.

## Installation sur hadès

1. Compte système et base :

   ```sh
   useradd --system --no-create-home --home-dir /opt/cerbere --shell /usr/sbin/nologin cerbere
   sudo -u postgres createuser cerbere
   sudo -u postgres psql -c "grant pg_monitor to cerbere"
   sudo -u postgres createdb -O cerbere cerbere
   ```

2. Statistiques de requêtes : `shared_preload_libraries = 'pg_stat_statements'` dans `/etc/postgresql/18/main/conf.d/statements.conf`, redémarrer Postgres, puis `create extension pg_stat_statements` dans la base `cerbere`.
3. Configuration dans `/etc/cerbere.env` :
   - `SITES` : hôtes suivis, séparés par des virgules ;
   - `SERVICES` : services systemd affichés ;
   - `TIME_ZONE` (`Europe/Paris`), `PORT` (3100), `SYSLOG_PORT` (5140) ;
   - `DATABASE_URL` (facultatif) : par défaut, la base `cerbere` par le socket local ;
   - `SMTP_USER` et `SMTP_PASSWORD` : compte Gmail qui envoie les alertes, avec un [mot de passe d'application](https://myaccount.google.com/apppasswords) ; sans eux, les alertes ne partent qu'en notification web ;
   - `ALERT_EMAIL` (facultatif) : destinataire des alertes, par défaut `SMTP_USER` ;
   - `PUBLIC_URL` (facultatif) : adresse de Cerbère dans les alertes, par défaut `https://cerbere.animi.st`.
4. Service : copier `hades/cerbere.service` dans `/etc/systemd/system/`, puis `systemctl enable cerbere`.
5. `run deploy`, puis `run nginx` : format de log, envoi des logs des sites suivis et site `cerbere.animi.st`.
6. Après l'enregistrement DNS de `cerbere.animi.st` : `certbot --nginx -d cerbere.animi.st`, puis le mot de passe dans `/etc/nginx/cerbere.htpasswd` (`openssl passwd -apr1`).

## Commandes

| Commande | Rôle |
| --- | --- |
| `run test` | tests unitaires |
| `run deploy` | envoie le code sur hadès et redémarre le service |
| `run nginx` | installe la config Nginx et branche les logs des sites suivis |
| `run status` | état du service |
| `run logs` | suit les logs du service |
