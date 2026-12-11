# Cerbère

Cerbère garde hadès : un tableau de bord léger qui suit la santé du serveur et la fréquentation de ses sites, sans aucun script dans les pages visitées.

## Fonctionnalités

- **Système** : processeur, mémoire, swap, disque, réseau, charge, et l'état des services (actif, depuis quand, mémoire, redémarrages).
- **Un onglet par site** : visiteurs actifs sur 5 minutes pour repérer les pics d'affluence, visiteurs par jour, pages chargées, requêtes et erreurs, temps de réponse, pages les plus chargées et sites référents. Les robots sont comptés à part.
- **Postgres** : connexions, transactions par seconde, lectures en cache, taille des bases et requêtes les plus coûteuses.
- Périodes de 1 heure à 1 an, mise à jour chaque minute, thème clair ou sombre selon le système.

Les visiteurs sont comptés à partir des logs de Nginx, côté serveur. Leur adresse IP n'est jamais enregistrée : elle sert seulement à calculer une empreinte anonyme, qui change chaque jour.

## Utilisation

Ouvrir https://cerbere.animi.st et se connecter avec l'identifiant et le mot de passe de Cerbère.
