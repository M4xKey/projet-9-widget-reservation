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
| `data-mode` | `hebergement` (arrivée/départ/voyageurs) ou `restaurant` (date/heure/couverts) |
| `data-couleur` | Couleur du bouton — accordée à la charte du site hôte |
| `data-cible` | Sélecteur du conteneur (défaut : `#reservation-widget`) — permet plusieurs widgets par page |

## Le flux complet

1. Le visiteur remplit le formulaire (validation instantanée côté widget, revalidation côté backend).
2. Le backend enregistre la demande (`en_attente`) et notifie le commerçant par email.
3. Le commerçant confirme ou refuse dans le dashboard, avec un message optionnel.
4. Le client final reçoit l'email de réponse. Une demande dont la date passe sans réponse s'affiche `expirée` (état calculé, jamais figé en base).

Machine à états : `en_attente → confirmee | refusee` (terminaux). Anti-spam : honeypot `site-web` + rate limit 5/min/IP côté backend.

## Tester

- `1-tester.bat` : 6 tests node:test du cœur (validation, payloads, honeypot).
- `page-demo.html` : un faux site client avec DEUX widgets (chambres + table). Backend démarré, remplacer `VOTRE_CLE_API` par une clé du dashboard, double-cliquer la page.

## Mise à jour requise côté backend et dashboard

Ce widget s'appuie sur des ajouts livrés en même temps que lui : lancer `5-mettre-a-jour-base.bat` dans `projet-7-backend-leads` (migration de la table demandes + 35 tests), et relancer `1-installer-et-tester.bat` dans `projet-8-admin-leads` (nouvel onglet Demandes).

## Vendable en produit

Ce widget est conçu pour être vendu seul, en abonnement, à des hébergeurs/restaurateurs qui ONT déjà un site : leur intégration = 2 lignes à coller. Le pitch : « vos demandes de réservation dans une boîte propre, avec réponse en un clic et email automatique au client — sans commission, contrairement aux plateformes ».
