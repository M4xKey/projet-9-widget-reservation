/* ============================================================================
   WIDGET DE RÉSERVATION EMBARQUABLE — vanilla JS, zéro dépendance, un fichier.
   ============================================================================
   Intégration sur N'IMPORTE QUEL site (même pas fait par toi) :

     <div id="reservation-widget"></div>
     <script src="https://ton-cdn/widget.js"
             data-api="https://ton-backend.example.com"
             data-cle="lead_xxxxxxxx"
             data-mode="restaurant"         (ou "hebergement", ou "rdv")
             data-couleur="#b3541e"></script>

   Le widget lit sa configuration sur sa propre balise <script>, injecte ses
   styles (préfixés rw- pour ne pas polluer le site hôte), affiche le
   formulaire du mode choisi, et poste sur POST /demandes avec la clé API.
   Anti-spam : champ honeypot "site-web" (le backend fait le reste).

   v2 (créneaux) : pour les modes "restaurant" et "rdv", si le commerçant a
   défini un planning dans son dashboard, le widget interroge
   GET /disponibilites et affiche des PASTILLES de créneaux (les complets sont
   grisés) à la place du champ heure libre. Sans planning configuré — ou si
   l'appel échoue — il retombe sur le champ heure libre d'origine : rien ne
   casse pour les sites existants.

   v3 (plan de salle) : mode "restaurant" uniquement, si le commerçant a dessiné
   un plan de salle dans son dashboard, une fois le créneau choisi le widget
   interroge GET /plan et affiche un PLAN CLIQUABLE façon plan d'avion : chaque
   table (libre / occupée / trop petite / choisie), son éventuel supplément en
   euros, et un bouton "Peu importe". La sélection est OPTIONNELLE — le client
   peut toujours laisser le restaurant choisir. Sans plan configuré ou si
   l'appel échoue : aucune étape en plus, comportement v2 inchangé.

   Le cœur (validation, construction du payload, état d'une pastille) est
   exposé en bas de fichier pour les tests node:test — le navigateur, lui,
   n'exécute que l'IIFE.
   ========================================================================= */
(function () {
  "use strict";

  // --------------------------------------------------------------------------
  // CŒUR PUR (testable) : validation, payload, état des pastilles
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
      plan: "Choisissez votre table",
      peuImporte: "Peu importe la table",
      surPlace: "à régler sur place",
      enLigne: "payable en ligne après confirmation",
    },
    rdv: {
      titre: "Prendre rendez-vous",
      dateDebut: "Date",
      heure: "Heure",
      nbPersonnes: "Personnes",
      bouton: "Demander ce rendez-vous",
    },
  };

  /**
   * Valide les valeurs saisies. Retourne une liste d'erreurs (vide = OK).
   * `maintenant` est injectable pour les tests. `avecCreneaux` = le widget
   * affiche des pastilles : on exige alors un créneau choisi, pas une heure.
   */
  function validerChamps(valeurs, mode, maintenant, avecCreneaux) {
    maintenant = maintenant || new Date();
    var erreurs = [];
    var estAvecHeure = mode === "restaurant" || mode === "rdv";

    if (!valeurs.nom || !valeurs.nom.trim()) erreurs.push("Votre nom est requis");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(valeurs.email || "")) {
      erreurs.push("Un email valide est requis");
    }

    var nb = Number(valeurs.nbPersonnes);
    if (!nb || nb < 1) erreurs.push("Le nombre de personnes est requis");

    if (!valeurs.dateDebut) {
      erreurs.push("La date est requise");
    } else if (!avecCreneaux) {
      var debut = new Date(
        estAvecHeure ? valeurs.dateDebut + "T" + (valeurs.heure || "00:00") : valeurs.dateDebut
      );
      if (isNaN(debut.getTime())) {
        erreurs.push("Date invalide");
      } else if (debut < maintenant) {
        erreurs.push("Cette date est déjà passée");
      }
    }

    if (avecCreneaux) {
      // Le créneau porte déjà l'heure exacte (ISO renvoyé par /disponibilites).
      if (!valeurs.creneauIso) erreurs.push("Choisissez un créneau");
    } else if (estAvecHeure && !valeurs.heure) {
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
    var estAvecHeure = mode === "restaurant" || mode === "rdv";
    return {
      type: mode,
      nom: (valeurs.nom || "").trim(),
      email: (valeurs.email || "").trim(),
      telephone: (valeurs.telephone || "").trim() || undefined,
      message: (valeurs.message || "").trim() || undefined,
      nbPersonnes: Number(valeurs.nbPersonnes),
      dateDebut: valeurs.creneauIso
        ? valeurs.creneauIso // pastille choisie : l'ISO vient du backend
        : estAvecHeure
          ? new Date(valeurs.dateDebut + "T" + valeurs.heure).toISOString()
          : new Date(valeurs.dateDebut).toISOString(),
      dateFin: mode === "hebergement" ? new Date(valeurs.dateFin).toISOString() : undefined,
      // Sélection de table (v3) : absente = "peu importe", le backend l'ignore.
      tableId: valeurs.tableId ? Number(valeurs.tableId) : undefined,
      // Honeypot : transmis tel quel — vide pour un humain
      "site-web": valeurs["site-web"] || "",
    };
  }

  // --- Plan de salle (v3) : fonctions pures ---------------------------------

  /** "8,50 €" / "8 €" — montant du supplément côté widget (pas d'Intl garanti). */
  function formaterSupplement(euros) {
    var n = Number(euros) || 0;
    if (n <= 0) return "";
    if (n % 1 === 0) return "+" + n + " €";
    return "+" + n.toFixed(2).replace(".", ",") + " €";
  }

  /**
   * État d'affichage d'une table sur le plan, pour un groupe donné :
   * "choisie" (sélectionnée), "occupee" (prise sur ce créneau), "trop-petite"
   * (capacité < groupe), "libre" sinon.
   */
  function etatTable(table, nbPersonnes, tableChoisieId) {
    if (tableChoisieId != null && String(table.id) === String(tableChoisieId)) {
      return "choisie";
    }
    if (!table.libre) return "occupee";
    if (nbPersonnes && table.capacite < Number(nbPersonnes)) return "trop-petite";
    return "libre";
  }

  /** Récap texte de la table choisie (affiché avant l'envoi et dans le titre). */
  function recapTable(table, paiementSupplement, textes) {
    if (!table) return textes.peuImporte;
    var base = "Table " + table.nom + (table.zone ? " · " + table.zone : "");
    var sup = formaterSupplement(table.supplementEuros);
    if (!sup) return base;
    var comment = paiementSupplement === "en_ligne" ? textes.enLigne : textes.surPlace;
    return base + " · " + sup + " (" + comment + ")";
  }

  var PLAN_CELLULE = 46; // px par case de la grille

  /**
   * Construit le SVG du plan de salle. Pur : rend une chaîne, testable.
   * Chaque table porte data-table-id et une classe d'état ; le clic est câblé
   * côté navigateur. Les tables occupées/trop petites sont non sélectionnables.
   */
  function construireSvgPlan(plan, tables, nbPersonnes, tableChoisieId, couleur) {
    var largeur = plan.colonnes * PLAN_CELLULE;
    var hauteur = plan.lignes * PLAN_CELLULE;
    var formes = tables
      .map(function (t) {
        var etat = etatTable(t, nbPersonnes, tableChoisieId);
        var indispo = etat === "occupee" || etat === "trop-petite";
        var x = t.x * PLAN_CELLULE + 3;
        var y = t.y * PLAN_CELLULE + 3;
        var w = (t.largeur || 1) * PLAN_CELLULE - 6;
        var h = (t.hauteur || 1) * PLAN_CELLULE - 6;
        var cx = x + w / 2;
        var cy = y + h / 2;
        var remplissage = etat === "choisie" ? couleur : "#ffffff";
        var texteCouleur = etat === "choisie" ? "#ffffff" : indispo ? "#9aa2a8" : "#223";
        var forme =
          t.forme === "rond"
            ? '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + w / 2 + '" ry="' + h / 2 + '"'
            : '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="6"';
        var sup = formaterSupplement(t.supplementEuros);
        return (
          '<g class="rw-table rw-table-' + etat + '" data-table-id="' + t.id + '"' +
          (indispo ? "" : ' tabindex="0" role="button"') +
          ' aria-label="Table ' + t.nom + (sup ? " " + sup : "") + '">' +
          forme + ' fill="' + remplissage + '" stroke="' + (etat === "choisie" ? couleur : "#c3c9cd") +
          '" stroke-width="1.5"' + (indispo ? ' stroke-dasharray="4 3"' : "") + "/>" +
          '<text x="' + cx + '" y="' + (sup ? cy - 2 : cy + 4) +
          '" text-anchor="middle" font-size="13" font-weight="700" fill="' + texteCouleur + '">' +
          t.nom + "</text>" +
          (sup
            ? '<text x="' + cx + '" y="' + (cy + 12) +
              '" text-anchor="middle" font-size="10" fill="' + texteCouleur + '">' + sup + "</text>"
            : "") +
          "</g>"
        );
      })
      .join("");
    return (
      '<svg class="rw-plan-svg" viewBox="0 0 ' + largeur + " " + hauteur +
      '" width="100%" role="group" aria-label="Plan de salle">' + formes + "</svg>"
    );
  }

  /**
   * État d'affichage d'une pastille de créneau pour un nombre de personnes.
   * "complet" = 0 place, "insuffisant" = pas assez pour ce groupe, "libre" sinon.
   */
  function etatCreneau(creneau, nbPersonnes) {
    if (!creneau.restant || creneau.restant <= 0) return "complet";
    if (nbPersonnes && creneau.restant < Number(nbPersonnes)) return "insuffisant";
    return "libre";
  }

  // --------------------------------------------------------------------------
  // PARTIE NAVIGATEUR (ignorée par les tests node)
  // --------------------------------------------------------------------------
  if (typeof document !== "undefined" && document.currentScript) {
    var script = document.currentScript;
    var modeAttr = script.getAttribute("data-mode");
    var config = {
      api: script.getAttribute("data-api") || "http://localhost:3000",
      cle: script.getAttribute("data-cle") || "",
      mode: modeAttr === "restaurant" || modeAttr === "rdv" ? modeAttr : "hebergement",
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
      ".rw button[type=submit]{margin-top:14px;width:100%;padding:10px;border:none;border-radius:8px;font:inherit;font-weight:700;cursor:pointer;color:#fff}" +
      ".rw button:disabled{opacity:.6}" +
      ".rw-erreurs{color:#b42318;font-size:.85rem;margin:8px 0 0;padding-left:18px}" +
      ".rw-succes{color:#157f3d;font-weight:600}" +
      ".rw-hp{position:absolute;left:-9999px;height:0;overflow:hidden}" +
      ".rw-creneaux{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}" +
      ".rw-creneau{padding:6px 12px;border:1px solid #ccc;border-radius:999px;background:#fff;color:#222;font:inherit;font-size:.85rem;cursor:pointer}" +
      ".rw-creneau[disabled]{opacity:.4;cursor:not-allowed;text-decoration:line-through}" +
      ".rw-creneau[aria-pressed=true]{color:#fff;border-color:transparent}" +
      ".rw-note{font-size:.8rem;color:#666;margin:6px 0 0}" +
      ".rw-libelle{width:100%;font-size:.75rem;font-weight:600;color:#666;margin:4px 0 0}" +
      ".rw-zone-plan{margin-top:12px}" +
      ".rw-plan-cadre{border:1px solid #e2e6e9;border-radius:10px;padding:8px;background:#f7f9fa;overflow:auto}" +
      ".rw-plan-svg{display:block;max-width:100%}" +
      ".rw-table{cursor:pointer}" +
      ".rw-table-occupee,.rw-table-trop-petite{cursor:not-allowed}" +
      ".rw-table:not(.rw-table-occupee):not(.rw-table-trop-petite):hover text{fill:#000}" +
      ".rw-table[tabindex]:focus{outline:2px solid #2563eb;outline-offset:2px}" +
      ".rw-plan-legende{display:flex;flex-wrap:wrap;gap:10px;font-size:.72rem;color:#555;margin:6px 0 0}" +
      ".rw-plan-legende span{display:inline-flex;align-items:center;gap:4px}" +
      ".rw-pastille-l{width:11px;height:11px;border-radius:3px;border:1px solid #c3c9cd;background:#fff}" +
      ".rw-pastille-o{width:11px;height:11px;border-radius:3px;border:1px dashed #9aa2a8;background:#eef1f2}" +
      ".rw-plan-choix{font-size:.85rem;font-weight:600;margin:8px 0 0}" +
      ".rw-peu-importe{margin-top:6px;padding:5px 12px;border:1px solid #ccc;border-radius:999px;background:#fff;font:inherit;font-size:.82rem;cursor:pointer}" +
      ".rw-peu-importe[aria-pressed=true]{color:#fff;border-color:transparent}";
    document.head.appendChild(style);
  }

  function rendreFormulaire(conteneur, config) {
    var t = TEXTES[config.mode];
    var estAvecHeure = config.mode === "restaurant" || config.mode === "rdv";

    conteneur.innerHTML =
      '<form class="rw" novalidate>' +
      "<h3>" + t.titre + "</h3>" +
      '<div class="rw-hp" aria-hidden="true"><label>Ne pas remplir</label><input name="site-web" tabindex="-1" autocomplete="off"></div>' +
      '<div class="rw-ligne"><div><label>' + t.dateDebut + '</label><input type="date" name="dateDebut" required></div>' +
      (estAvecHeure
        ? '<div><label>' + t.nbPersonnes + '</label><input type="number" name="nbPersonnes" min="1" max="100" value="2" required></div>'
        : '<div><label>' + t.dateFin + '</label><input type="date" name="dateFin" required></div>') +
      "</div>" +
      (estAvecHeure
        ? '<div class="rw-zone-heure"><p class="rw-note">Choisissez une date pour voir les disponibilités.</p></div>'
        : '<label>' + t.nbPersonnes + '</label><input type="number" name="nbPersonnes" min="1" max="100" value="2" required>') +
      // Plan de salle (v3, restaurant uniquement) : rempli après le choix du créneau
      (config.mode === "restaurant" ? '<div class="rw-zone-plan"></div>' : "") +
      '<div class="rw-ligne"><div><label>Nom</label><input type="text" name="nom" autocomplete="name" required></div>' +
      '<div><label>Téléphone (optionnel)</label><input type="tel" name="telephone" autocomplete="tel"></div></div>' +
      '<label>Email</label><input type="email" name="email" autocomplete="email" required>' +
      '<label>Message (optionnel)</label><textarea name="message" rows="2"></textarea>' +
      '<ul class="rw-erreurs" hidden></ul>' +
      "<button type=\"submit\">" + t.bouton + "</button>" +
      "</form>";

    var form = conteneur.querySelector("form");
    var listeErreurs = form.querySelector(".rw-erreurs");
    var bouton = form.querySelector('button[type="submit"]');
    bouton.style.background = config.couleur; // couleur par instance

    // ---- état v2 : créneaux ------------------------------------------------
    var zoneHeure = form.querySelector(".rw-zone-heure"); // null en hébergement
    var avecCreneaux = false; // le site a un planning → pastilles affichées
    var creneauxCourants = [];
    var creneauChoisi = null; // ISO du créneau sélectionné

    // ---- état v3 : plan de salle (restaurant uniquement) --------------------
    var zonePlan = form.querySelector(".rw-zone-plan"); // null hors restaurant
    var planActif = false; // le site a dessiné un plan → tables affichées
    var planCourant = null; // { colonnes, lignes }
    var tablesCourantes = [];
    var paiementSupplement = "sur_place";
    var tableChoisie = null; // id de la table sélectionnée, null = "peu importe"

    function heureLibre() {
      // Fallback : champ heure libre (comportement d'origine).
      avecCreneaux = false;
      creneauChoisi = null;
      zoneHeure.innerHTML = '<label>' + t.heure + '</label><input type="time" name="heure" required>';
      // v3 : même sans planning de créneaux, un plan de salle peut exister —
      // on le charge dès que date + heure libre sont saisies.
      var heureInput = zoneHeure.querySelector('[name="heure"]');
      if (heureInput && config.mode === "restaurant") {
        heureInput.addEventListener("change", function () {
          reinitPlan();
          chargerPlan(instantCourant());
        });
      }
    }

    function peindrePastilles() {
      var nb = Number(form.querySelector('[name="nbPersonnes"]').value) || 1;
      var html = "";
      var libellePrecedent = null;
      creneauxCourants.forEach(function (c) {
        if (c.libelle && c.libelle !== libellePrecedent) {
          html += '<p class="rw-libelle">' + c.libelle + "</p>";
          libellePrecedent = c.libelle;
        }
        var etat = etatCreneau(c, nb);
        var choisi = creneauChoisi === c.iso && etat === "libre";
        html +=
          '<button type="button" class="rw-creneau" data-iso="' + c.iso + '"' +
          (etat === "libre" ? "" : " disabled") +
          ' aria-pressed="' + (choisi ? "true" : "false") + '"' +
          (choisi ? ' style="background:' + config.couleur + '"' : "") +
          ">" + c.heure + "</button>";
      });
      zoneHeure.innerHTML =
        "<label>" + t.heure + "</label>" +
        (html
          ? '<div class="rw-creneaux">' + html + "</div>"
          : '<p class="rw-note">Aucun créneau disponible ce jour-là — essayez une autre date.</p>');

      zoneHeure.querySelectorAll(".rw-creneau").forEach(function (pastille) {
        pastille.addEventListener("click", function () {
          creneauChoisi = pastille.getAttribute("data-iso");
          peindrePastilles();
          chargerPlan(creneauChoisi); // v3 : le créneau connu, on montre les tables
        });
      });
    }

    // ---- v3 : plan de salle -------------------------------------------------
    function reinitPlan() {
      planActif = false;
      tableChoisie = null;
      tablesCourantes = [];
      if (zonePlan) zonePlan.innerHTML = "";
    }

    function instantCourant() {
      if (creneauChoisi) return creneauChoisi;
      var date = form.querySelector('[name="dateDebut"]').value;
      var heureEl = form.querySelector('[name="heure"]');
      if (date && heureEl && heureEl.value) {
        return new Date(date + "T" + heureEl.value).toISOString();
      }
      return null;
    }

    function peindrePlan() {
      if (!zonePlan) return;
      var nb = Number(form.querySelector('[name="nbPersonnes"]').value) || 1;
      var svg = construireSvgPlan(planCourant, tablesCourantes, nb, tableChoisie, config.couleur);
      var tableObj = tablesCourantes.filter(function (x) {
        return String(x.id) === String(tableChoisie);
      })[0] || null;

      zonePlan.innerHTML =
        "<label>" + t.plan + "</label>" +
        '<div class="rw-plan-cadre">' + svg + "</div>" +
        '<div class="rw-plan-legende">' +
        '<span><span class="rw-pastille-l"></span>Libre</span>' +
        '<span><span class="rw-pastille-o"></span>Occupée / trop petite</span>' +
        "</div>" +
        '<button type="button" class="rw-peu-importe" aria-pressed="' +
        (tableChoisie == null ? "true" : "false") + '"' +
        (tableChoisie == null ? ' style="background:' + config.couleur + '"' : "") +
        ">" + t.peuImporte + "</button>" +
        '<p class="rw-plan-choix">' + recapTable(tableObj, paiementSupplement, t) + "</p>";

      zonePlan.querySelectorAll(".rw-table").forEach(function (g) {
        if (
          g.classList.contains("rw-table-occupee") ||
          g.classList.contains("rw-table-trop-petite")
        ) return; // non sélectionnable
        var choisir = function () {
          tableChoisie = g.getAttribute("data-table-id");
          peindrePlan();
        };
        g.addEventListener("click", choisir);
        g.addEventListener("keydown", function (e) {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            choisir();
          }
        });
      });
      zonePlan.querySelector(".rw-peu-importe").addEventListener("click", function () {
        tableChoisie = null;
        peindrePlan();
      });
    }

    function chargerPlan(creneauIso) {
      if (!zonePlan || config.mode !== "restaurant" || !creneauIso) return;
      zonePlan.innerHTML = '<p class="rw-note">Chargement du plan de salle…</p>';
      tableChoisie = null;

      fetch(config.api + "/plan?creneau=" + encodeURIComponent(creneauIso), {
        headers: { "X-Api-Key": config.cle },
      })
        .then(function (res) {
          if (!res.ok) throw new Error("plan indisponible");
          return res.json();
        })
        .then(function (corps) {
          if (!corps.planConfigure) return reinitPlan(); // pas de plan : rien de plus
          planActif = true;
          planCourant = corps.plan;
          tablesCourantes = corps.tables;
          paiementSupplement = corps.paiementSupplement || "sur_place";
          peindrePlan();
        })
        .catch(reinitPlan); // API muette : on ne bloque jamais le client
    }

    function chargerDisponibilites() {
      var date = form.querySelector('[name="dateDebut"]').value;
      if (!date) return;
      zoneHeure.innerHTML = '<p class="rw-note">Recherche des disponibilités…</p>';
      creneauChoisi = null;
      reinitPlan(); // changer de date invalide la sélection de table

      fetch(config.api + "/disponibilites?date=" + encodeURIComponent(date) + "&mode=" + config.mode, {
        headers: { "X-Api-Key": config.cle },
      })
        .then(function (res) {
          if (!res.ok) throw new Error("indisponible");
          return res.json();
        })
        .then(function (corps) {
          if (!corps.planningConfigure) return heureLibre(); // pas de planning : heure libre
          avecCreneaux = true;
          creneauxCourants = corps.creneaux;
          peindrePastilles();
        })
        .catch(heureLibre); // API injoignable : on ne bloque jamais le client
    }

    if (estAvecHeure) {
      form.querySelector('[name="dateDebut"]').addEventListener("change", chargerDisponibilites);
      form.querySelector('[name="nbPersonnes"]').addEventListener("change", function () {
        if (avecCreneaux) peindrePastilles(); // re-griser selon la taille du groupe
        if (planActif) peindrePlan(); // re-griser les tables trop petites
      });
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();

      var valeurs = {};
      new FormData(form).forEach(function (v, k) {
        valeurs[k] = v;
      });
      if (avecCreneaux) valeurs.creneauIso = creneauChoisi;
      if (planActif && tableChoisie != null) valeurs.tableId = tableChoisie;

      var erreurs = validerChamps(valeurs, config.mode, undefined, avecCreneaux);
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
              // 409 = créneau OU table parti(e) entre-temps : on rafraîchit.
              if (res.status === 409) {
                if (avecCreneaux) chargerDisponibilites();
                else if (planActif) chargerPlan(instantCourant());
              }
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
    module.exports = {
      validerChamps,
      construirePayload,
      etatCreneau,
      TEXTES,
      // v3 : plan de salle
      formaterSupplement,
      etatTable,
      recapTable,
      construireSvgPlan,
    };
  }
})();
