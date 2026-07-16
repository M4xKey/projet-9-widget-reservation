/* ============================================================================
   WIDGET DE RÉSERVATION EMBARQUABLE — vanilla JS, zéro dépendance, un fichier.
   ============================================================================
   Intégration sur N'IMPORTE QUEL site (même pas fait par toi) :

     <div id="reservation-widget"></div>
     <script src="https://ton-cdn/widget.js"
             data-api="https://ton-backend.example.com"
             data-cle="lead_xxxxxxxx"
             data-mode="hebergement"        (ou "restaurant")
             data-couleur="#b3541e"></script>

   Le widget lit sa configuration sur sa propre balise <script>, injecte ses
   styles (préfixés rw- pour ne pas polluer le site hôte), affiche le
   formulaire du mode choisi, et poste sur POST /demandes avec la clé API.
   Anti-spam : champ honeypot "site-web" (le backend fait le reste).

   Le cœur (validation, construction du payload) est exposé en bas de fichier
   pour les tests node:test — le navigateur, lui, n'exécute que l'IIFE.
   ========================================================================= */
(function () {
  "use strict";

  // --------------------------------------------------------------------------
  // CŒUR PUR (testable) : validation des champs et construction du payload
  // --------------------------------------------------------------------------
  var TEXTES = {
    hebergement: {
      titre: "Demande de réservation",
      dateDebut: "Arrivée",
      dateFin: "Départ",
      nbPersonnes: "Voyageurs",
      bouton: "Envoyer ma demande",
    },
    restaurant: {
      titre: "Réserver une table",
      dateDebut: "Date",
      heure: "Heure",
      nbPersonnes: "Couverts",
      bouton: "Demander cette table",
    },
  };

  /**
   * Valide les valeurs saisies. Retourne une liste d'erreurs (vide = OK).
   * `maintenant` est injectable pour les tests.
   */
  function validerChamps(valeurs, mode, maintenant) {
    maintenant = maintenant || new Date();
    var erreurs = [];

    if (!valeurs.nom || !valeurs.nom.trim()) erreurs.push("Votre nom est requis");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(valeurs.email || "")) {
      erreurs.push("Un email valide est requis");
    }

    var nb = Number(valeurs.nbPersonnes);
    if (!nb || nb < 1) erreurs.push("Le nombre de personnes est requis");

    if (!valeurs.dateDebut) {
      erreurs.push("La date est requise");
    } else {
      var debut = new Date(
        mode === "restaurant" ? valeurs.dateDebut + "T" + (valeurs.heure || "00:00") : valeurs.dateDebut
      );
      if (isNaN(debut.getTime())) {
        erreurs.push("Date invalide");
      } else if (debut < maintenant) {
        erreurs.push("Cette date est déjà passée");
      }
    }

    if (mode === "restaurant" && !valeurs.heure) {
      erreurs.push("L'heure est requise");
    }

    if (mode === "hebergement") {
      if (!valeurs.dateFin) {
        erreurs.push("La date de départ est requise");
      } else if (valeurs.dateDebut && valeurs.dateFin <= valeurs.dateDebut) {
        erreurs.push("Le départ doit être après l'arrivée");
      }
    }

    return erreurs;
  }

  /** Construit le corps JSON attendu par POST /demandes du backend. */
  function construirePayload(valeurs, mode) {
    return {
      type: mode,
      nom: (valeurs.nom || "").trim(),
      email: (valeurs.email || "").trim(),
      telephone: (valeurs.telephone || "").trim() || undefined,
      message: (valeurs.message || "").trim() || undefined,
      nbPersonnes: Number(valeurs.nbPersonnes),
      dateDebut:
        mode === "restaurant"
          ? new Date(valeurs.dateDebut + "T" + valeurs.heure).toISOString()
          : new Date(valeurs.dateDebut).toISOString(),
      dateFin: mode === "hebergement" ? new Date(valeurs.dateFin).toISOString() : undefined,
      // Honeypot : transmis tel quel — vide pour un humain
      "site-web": valeurs["site-web"] || "",
    };
  }

  // --------------------------------------------------------------------------
  // PARTIE NAVIGATEUR (ignorée par les tests node)
  // --------------------------------------------------------------------------
  if (typeof document !== "undefined" && document.currentScript) {
    var script = document.currentScript;
    var config = {
      api: script.getAttribute("data-api") || "http://localhost:3000",
      cle: script.getAttribute("data-cle") || "",
      mode: script.getAttribute("data-mode") === "restaurant" ? "restaurant" : "hebergement",
      couleur: script.getAttribute("data-couleur") || "#2563eb",
      cible: script.getAttribute("data-cible") || "#reservation-widget",
    };

    var demarrer = function () {
      var conteneur = document.querySelector(config.cible);
      if (!conteneur) return console.error("[widget-reservation] cible introuvable :", config.cible);
      injecterStyles();
      rendreFormulaire(conteneur, config);
    };

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", demarrer);
    } else {
      demarrer();
    }
  }

  function injecterStyles() {
    // Styles partagés injectés UNE fois ; la couleur, elle, est posée en
    // inline par instance (deux widgets de couleurs différentes cohabitent).
    if (document.getElementById("rw-styles")) return;
    var style = document.createElement("style");
    style.id = "rw-styles";
    style.textContent =
      ".rw{font-family:system-ui,sans-serif;max-width:420px;border:1px solid #ddd;border-radius:12px;padding:20px;background:#fff;color:#222}" +
      ".rw h3{margin:0 0 12px;font-size:1.15rem}" +
      ".rw label{display:block;font-size:.8rem;font-weight:600;margin:10px 0 3px}" +
      ".rw input,.rw textarea{width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #ccc;border-radius:8px;font:inherit}" +
      ".rw-ligne{display:flex;gap:10px}.rw-ligne>div{flex:1}" +
      ".rw button{margin-top:14px;width:100%;padding:10px;border:none;border-radius:8px;font:inherit;font-weight:700;cursor:pointer;color:#fff}" +
      ".rw button:disabled{opacity:.6}" +
      ".rw-erreurs{color:#b42318;font-size:.85rem;margin:8px 0 0;padding-left:18px}" +
      ".rw-succes{color:#157f3d;font-weight:600}" +
      ".rw-hp{position:absolute;left:-9999px;height:0;overflow:hidden}";
    document.head.appendChild(style);
  }

  function rendreFormulaire(conteneur, config) {
    var t = TEXTES[config.mode];
    var estResto = config.mode === "restaurant";

    conteneur.innerHTML =
      '<form class="rw" novalidate>' +
      "<h3>" + t.titre + "</h3>" +
      '<div class="rw-hp" aria-hidden="true"><label>Ne pas remplir</label><input name="site-web" tabindex="-1" autocomplete="off"></div>' +
      '<div class="rw-ligne"><div><label>' + t.dateDebut + '</label><input type="date" name="dateDebut" required></div>' +
      (estResto
        ? '<div><label>' + t.heure + '</label><input type="time" name="heure" required></div>'
        : '<div><label>' + t.dateFin + '</label><input type="date" name="dateFin" required></div>') +
      "</div>" +
      '<label>' + t.nbPersonnes + '</label><input type="number" name="nbPersonnes" min="1" max="100" value="2" required>' +
      '<div class="rw-ligne"><div><label>Nom</label><input type="text" name="nom" autocomplete="name" required></div>' +
      '<div><label>Téléphone (optionnel)</label><input type="tel" name="telephone" autocomplete="tel"></div></div>' +
      '<label>Email</label><input type="email" name="email" autocomplete="email" required>' +
      '<label>Message (optionnel)</label><textarea name="message" rows="2"></textarea>' +
      '<ul class="rw-erreurs" hidden></ul>' +
      "<button type=\"submit\">" + t.bouton + "</button>" +
      "</form>";

    var form = conteneur.querySelector("form");
    var listeErreurs = form.querySelector(".rw-erreurs");
    var bouton = form.querySelector("button");
    bouton.style.background = config.couleur; // couleur par instance

    form.addEventListener("submit", function (event) {
      event.preventDefault();

      var valeurs = {};
      new FormData(form).forEach(function (v, k) {
        valeurs[k] = v;
      });

      var erreurs = validerChamps(valeurs, config.mode);
      if (erreurs.length > 0) {
        listeErreurs.innerHTML = erreurs.map(function (e) { return "<li>" + e + "</li>"; }).join("");
        listeErreurs.hidden = false;
        return;
      }
      listeErreurs.hidden = true;
      bouton.disabled = true;
      bouton.textContent = "Envoi...";

      fetch(config.api + "/demandes", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Api-Key": config.cle },
        body: JSON.stringify(construirePayload(valeurs, config.mode)),
      })
        .then(function (res) {
          if (!res.ok) {
            return res.json().then(function (corps) {
              throw new Error(corps.message || "Envoi impossible");
            });
          }
          conteneur.innerHTML =
            '<div class="rw"><p class="rw-succes">✓ Demande envoyée !</p>' +
            "<p>Vous recevrez une réponse par email très prochainement.</p></div>";
        })
        .catch(function (e) {
          listeErreurs.innerHTML = "<li>" + e.message + "</li>";
          listeErreurs.hidden = false;
          bouton.disabled = false;
          bouton.textContent = t.bouton;
        });
    });
  }

  // --- Export pour les tests node (invisible côté navigateur) -----------------
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { validerChamps, construirePayload, TEXTES };
  }
})();
