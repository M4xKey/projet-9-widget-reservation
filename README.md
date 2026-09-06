# Widget Réservation — embarquable sur n'importe quel site

Projet 9 de la roadmap. Un seul fichier `widget.js` (vanilla JS, zéro dépendance, ~6 Ko) qu'un commerçant colle dans SON site — même un site que tu n'as pas fait — pour recevoir des demandes de réservation. Le backend (projet 7) stocke, notifie le commerçant, et quand il répond depuis le dashboard (projet 8, onglet Demandes), le client final reçoit la confirmation ou le refus par email.

## Intégration (ce que tu factureras)

```html
<div id="reservation-widget"></div>
<script src="https://ton-cdn/widget.js"
        data-api="https://ton-backend.example.com"
        data-cle="lead_xxxxxxxx"
        data-mode="hebergement"
        data-couleur="#1d3a4a"></script>
```

| Attribut | Rôle |
|---|---|
| `data-api` | URL du backend leads (défaut : http://localhost:3000) |
| `data-cle` | La clé API du site (créée dans le dashboard, onglet Sites) |
| `data-mode` | `hebergement` (arrivée/départ/voyageurs), `restaurant` (date/créneau/couverts) ou `rdv` (coiffeur, spa, soins — date/créneau/personnes) |
| `data-couleur` | Couleur du bouton — accordée à la charte du site hôte |
| `data-cible` | Sélecteur du conteneur (défaut : `#reservation-widget`) — permet plusieurs widgets par page |

## Le flux complet

1. Le visiteur remplit le formulaire (validation instantanée côté widget, revalidation côté backend).
2. Le backend enregistre la demande (`en_attente`) et notifie le commerçant par email.
3. Le commerçant confirme ou refuse dans le dashboard, avec un message optionnel.
4. Le client final reçoit l'email de réponse. Une demande dont la date passe sans réponse s'affiche `expirée` (état calculé, jamais figé en base).

Machine à états : `en_attente → confirmee | refusee` (terminaux). Anti-spam : honeypot `site-web` + rate limit 5/min/IP côté backend.

## v2 — créneaux cliquables (modes restaurant et rdv)

Si le commerçant a défini un **planning** dans le dashboard (onglet Planning : plages hebdo, pas, capacité par créneau, fermetures), le widget appelle `GET /disponibilites` après le choix d'une date et affiche des **pastilles de créneaux** — les complets sont grisés, ceux trop petits pour le groupe aussi. Le backend revalide à l'envoi (409 si le créneau est parti entre-temps → les pastilles se rafraîchissent).

Règle de capacité : une demande **en attente** bloque ses places pendant un délai réglable par site (défaut 24 h) ; passé ce délai sans réponse, elles se libèrent. Une confirmée bloque, une refusée libère aussitôt.

**Sans planning configuré — ou si l'API est injoignable — le widget retombe sur le champ heure libre d'origine : aucun site existant ne casse.** Le mode `hebergement` n'est pas concerné par les créneaux.

## v3 — sélection de table (mode restaurant)

Si le restaurateur a dessiné un **plan de salle** dans le dashboard (onglet Salle), une fois le créneau choisi le widget appelle `GET /plan` et affiche un **plan cliquable façon plan d'avion** : chaque table est libre, occupée (elle a déjà une réservation qui chevauche ce créneau) ou trop petite pour le groupe (grisée, barrée). Le client sélectionne sa table, voit l'éventuel **supplément en euros**, et peut toujours cliquer « Peu importe » (la sélection est optionnelle).

Le supplément est **figé** au moment de la demande (le prix affiché fait foi) et encaissé selon le réglage du restaurant : **sur place**, ou **en ligne** — dans ce cas un lien Stripe part dans l'email de confirmation (jamais avant, donc aucun remboursement à gérer si le restaurateur refuse ; l'argent va directement sur son compte Stripe, sans commission). À la confirmation, le restaurateur peut re-proposer une autre table depuis l'onglet Demandes.

Occupation d'une table : deux réservations se gênent si leurs créneaux sont à moins de la **durée d'occupation** réglée par site (défaut 1 h 30). Même règle de blocage que la capacité (confirmée bloque, en attente bloque pendant le délai, refusée libère). Le backend revalide à l'envoi (409 si la table est partie entre-temps → le plan se rafraîchit). **Sans table active — ou si l'API est muette — aucune étape en plus : le widget se comporte comme en v2.**

## Tester

- `1-tester.bat` : 18 tests node:test du cœur (validation, payloads, créneaux, honeypot, plan de salle + suppléments).
- `page-demo.html` : un faux site client avec TROIS widgets (chambres + table + rdv). Backend démarré, clé API du dashboard configurée, double-cliquer la page.

## Mise à jour requise côté backend et dashboard

Ce widget s'appuie sur des ajouts livrés en même temps que lui : lancer `5-mettre-a-jour-base.bat` dans `projet-7-backend-leads` (migration plan de salle + 147 tests), et relancer `1-installer-et-tester.bat` dans `projet-8-admin-leads` (onglets Demandes, Planning et Salle).

## Vendable en produit

Ce widget est conçu pour être vendu seul, en abonnement, à des hébergeurs/restaurateurs qui ONT déjà un site : leur intégration = 2 lignes à coller. Le pitch : « vos demandes de réservation dans une boîte propre, avec réponse en un clic et email automatique au client — sans commission, contrairement aux plateformes ».
