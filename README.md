# Cerbère

Cerbère garde hadès : un tableau de bord léger qui suit la santé du serveur et la fréquentation de ses sites, sans aucun script dans les pages visitées.

## Fonctionnalités

- **System** : processeur, mémoire, swap, disque, réseau, charge, et l'état des services (actif, depuis quand, mémoire, redémarrages).
- **Postgres** : connexions, transactions par seconde, lectures en cache, taille des bases et requêtes les plus coûteuses.
- **Un onglet par site** : visiteurs actifs sur 5 minutes pour repérer les pics d'affluence, visiteurs par jour, pages chargées, requêtes et erreurs, temps de réponse, pages les plus chargées et sites référents. Les robots sont comptés à part.
- Sur les onglets System et Postgres, les indicateurs du moment passent au vert, au jaune ou au rouge selon leur seuil :

  | Indicateur | Jaune dès | Rouge dès |
  | --- | --- | --- |
  | Processeur | 70 % | 90 % |
  | Mémoire, disque | 75 % | 90 % |
  | Swap | 25 % | 50 % |
  | Charge, par cœur | 0,7 | 1 |
  | Connexions, sur le maximum de Postgres | 50 % | 80 % |
  | Transactions | 100 /s | 500 /s |
  | Lectures en cache | sous 99 % | sous 95 % |
  | Taille des bases, sur le cache de Postgres | 50 % | 100 % |
- **Alertes** par notification web et par mail, à l'apparition d'un problème puis à son retour à la normale :
  - un service arrêté ou qui redémarre en boucle, pendant 2 minutes ;
  - un indicateur au rouge pendant 5 minutes : processeur, mémoire, swap, disque, charge, connexions ou lectures en cache de Postgres ;
  - un site dont plus de 5 % des requêtes finissent en erreur serveur sur 5 minutes ;
  - un certificat HTTPS absent ou qui expire dans moins de 14 jours.
- Périodes de 1 heure (par défaut) à 1 an, mise à jour chaque minute, thème clair ou sombre selon le système.

Les visiteurs sont comptés à partir des logs de Nginx, côté serveur. Leur adresse IP n'est jamais enregistrée : elle sert seulement à calculer une empreinte anonyme, qui change chaque jour.

## Utilisation

Ouvrir https://cerbere.animi.st et se connecter avec l'identifiant et le mot de passe de Cerbère.

Pour recevoir les alertes sur un navigateur, cliquer sur « Enable alerts » en haut à droite et accepter les notifications. Le même bouton devient « Test alerts » : il envoie une notification et un mail de test.
