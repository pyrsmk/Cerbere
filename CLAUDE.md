# Cerbère

Commandes et fonctionnement : voir [DEVELOPMENT.md](DEVELOPMENT.md).

## Conventions

- Interface, alertes et mails en anglais (dates et nombres au format `en-GB`) ; documentation et échanges en français.
- Pas de commentaires dans le code, pas de dépendance hors `pg`, ni côté serveur ni dans la page.
- Les textes venus des données (chemins, référents, requêtes SQL) s'insèrent avec `textContent`, jamais `innerHTML`.
- Graphiques : palette et règles de `public/style.css` (couleurs de séries dans l'ordre `--series-1`, `--series-2`, `--series-3`, couleurs d'état réservées aux états), un seul axe par graphique, une légende dès deux séries.

## Pièges

- Le collecteur lit `/proc` : il ne tourne que sous Linux. En local, seuls les tests (`run test`) tournent.
- Un nouveau site suivi doit être ajouté à `SITES` dans `/etc/cerbere.env` et au `Runfile.rb`, puis `run nginx` pour brancher ses logs.
- Les seuils des indicateurs vivent dans `public/levels.js`, importé à la fois par la page et par les alertes (`src/alerts.js`) : un seuil changé change les deux.
- Les alertes comptent les minutes consécutives en mémoire : un redémarrage de Cerbère remet les compteurs à zéro, mais les incidents ouverts restent dans la table `incidents`. Les certificats sont vérifiés une fois par heure, sur `127.0.0.1:443`.
- Mails (SMTP de Gmail, `src/mail.js`) et notifications web (chiffrement RFC 8291 et VAPID, `src/push.js`) sont écrits sans dépendance. Les clés VAPID sont générées au premier lancement, dans la table `settings` : les changer désabonne tous les navigateurs.
- Le chemin envoyé par Nginx est `$request_uri` (avec la requête), et non `$uri`, que les `try_files` réécrivent en `/index.html` ; `src/traffic.js` retire la requête.
