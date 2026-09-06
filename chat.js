/* ============================================================================
   WIDGET DE CHAT EMBARQUABLE — vanilla JS, zéro dépendance, un fichier.
   ============================================================================
   Séparé de widget.js : un site peut embarquer l'un, l'autre, ou les deux.

     <script src="https://ton-cdn/chat.js"
             data-api="https://ton-backend.example.com"
             data-cle="lead_xxxxxxxx"
             data-couleur="#8a4d1f"
             data-nom="Le Chalet des Aiguilles"></script>

   Affiche une BULLE flottante en bas à droite ; au clic, un panneau de chat
   (en-tête, fil de messages, champ + bouton envoyer). Chaque envoi poste sur
   POST /chat avec la clé API du site (en-tête X-Api-Key) et l'historique de
   conversation. v1 : l'assistant répond aux questions et renvoie vers le
   formulaire de réservation de la page — pas de réservation depuis le chat.
   Anti-spam : champ honeypot "site-web" transmis vide (le backend fait le reste).

   Le cœur pur (payload, ajout immuable de message) est exposé en bas de fichier
   pour les tests node:test — le navigateur, lui, n'exécute que l'IIFE.
   ========================================================================= */
(function () {
  "use strict";

  // Fenêtre de contexte : on ne conserve/envoie que les 20 derniers messages
  // (le backend applique la même borne).
  var MAX_MESSAGES = 20;

  // --------------------------------------------------------------------------
  // CŒUR PUR (testable) : payload d'envoi + gestion immuable de l'historique
  // --------------------------------------------------------------------------

  /**
   * Construit le corps POSTé sur /chat : l'historique + le honeypot "site-web".
   * @param {Array<{role:string, content:string}>} messages
   * @param {string} [honeypot] - valeur du champ piège (vide pour un humain)
   */
  function construirePayloadChat(messages, honeypot) {
    return { messages: messages, "site-web": honeypot || "" };
  }

  /**
   * Renvoie un NOUVEAU tableau avec le message ajouté, plafonné aux 20 derniers
   * (immuable : ne modifie pas le tableau reçu).
   * @param {Array<{role:string, content:string}>} conversation
   * @param {string} role - "user" | "assistant"
   * @param {string} content
   */
  function ajouterMessage(conversation, role, content) {
    var suite = (conversation || []).concat([{ role: role, content: content }]);
    return suite.slice(-MAX_MESSAGES);
  }

  // --------------------------------------------------------------------------
  // PARTIE NAVIGATEUR (ignorée par les tests node)
  // --------------------------------------------------------------------------
  if (typeof document !== "undefined" && document.currentScript) {
    var script = document.currentScript;
    var config = {
      api: script.getAttribute("data-api") || "http://localhost:3000",
      cle: script.getAttribute("data-cle") || "",
      couleur: script.getAttribute("data-couleur") || "#2563eb",
      nom: script.getAttribute("data-nom") || "Assistant",
    };

    var demarrer = function () {
      injecterStyles();
      rendreWidget(config);
    };

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", demarrer);
    } else {
      demarrer();
    }
  }

  function injecterStyles() {
    // Styles partagés injectés UNE fois ; préfixe rc- pour ne pas polluer l'hôte.
    // La couleur d'accent est posée en inline par instance.
    if (document.getElementById("rc-styles")) return;
    var style = document.createElement("style");
    style.id = "rc-styles";
    style.textContent =
      ".rc-bulle{position:fixed;bottom:20px;right:20px;width:56px;height:56px;border-radius:50%;border:none;color:#fff;font-size:1.5rem;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.25);z-index:2147483000}" +
      ".rc-panneau{position:fixed;bottom:88px;right:20px;width:340px;max-width:calc(100vw - 40px);height:460px;max-height:calc(100vh - 120px);display:flex;flex-direction:column;background:#fff;color:#222;border-radius:14px;overflow:hidden;box-shadow:0 8px 30px rgba(0,0,0,.25);font-family:system-ui,sans-serif;z-index:2147483000}" +
      ".rc-panneau[hidden]{display:none}" +
      ".rc-entete{padding:12px 16px;color:#fff;font-weight:700;display:flex;justify-content:space-between;align-items:center}" +
      ".rc-fermer{background:none;border:none;color:#fff;font-size:1.2rem;cursor:pointer;line-height:1}" +
      ".rc-messages{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px;background:#f6f7f9}" +
      ".rc-msg{max-width:80%;padding:8px 11px;border-radius:12px;font-size:.9rem;line-height:1.35;white-space:pre-wrap;word-wrap:break-word}" +
      ".rc-msg-user{align-self:flex-end;color:#fff;border-bottom-right-radius:3px}" +
      ".rc-msg-assistant{align-self:flex-start;background:#fff;border:1px solid #e3e3e3;border-bottom-left-radius:3px}" +
      ".rc-msg-erreur{align-self:center;color:#b42318;font-size:.82rem}" +
      ".rc-msg-attente{align-self:flex-start;color:#888;font-style:italic}" +
      ".rc-forme{display:flex;gap:8px;padding:10px;border-top:1px solid #eee}" +
      ".rc-forme input{flex:1;padding:9px 11px;border:1px solid #ccc;border-radius:20px;font:inherit}" +
      ".rc-forme button{border:none;color:#fff;border-radius:20px;padding:0 16px;font:inherit;font-weight:700;cursor:pointer}" +
      ".rc-forme button:disabled{opacity:.6;cursor:not-allowed}" +
      ".rc-hp{position:absolute;left:-9999px;height:0;overflow:hidden}";
    document.head.appendChild(style);
  }

  function rendreWidget(config) {
    // Historique de la conversation (source de vérité pour le payload).
    var conversation = [];

    // --- Bulle flottante ----------------------------------------------------
    var bulle = document.createElement("button");
    bulle.className = "rc-bulle";
    bulle.type = "button";
    bulle.setAttribute("aria-label", "Ouvrir le chat");
    bulle.textContent = "💬";
    bulle.style.background = config.couleur;
    document.body.appendChild(bulle);

    // --- Panneau ------------------------------------------------------------
    var panneau = document.createElement("div");
    panneau.className = "rc-panneau";
    panneau.hidden = true;
    panneau.innerHTML =
      '<div class="rc-entete"><span></span><button type="button" class="rc-fermer" aria-label="Fermer">×</button></div>' +
      '<div class="rc-messages"></div>' +
      '<form class="rc-forme">' +
      '<div class="rc-hp" aria-hidden="true"><label>Ne pas remplir</label><input name="site-web" tabindex="-1" autocomplete="off"></div>' +
      '<input type="text" class="rc-champ" placeholder="Votre question…" autocomplete="off" required>' +
      '<button type="submit">Envoyer</button>' +
      "</form>";
    document.body.appendChild(panneau);

    // Titre (via textContent pour ne pas injecter de HTML depuis data-nom).
    panneau.querySelector(".rc-entete span").textContent = config.nom;
    var entete = panneau.querySelector(".rc-entete");
    entete.style.background = config.couleur;

    var zoneMessages = panneau.querySelector(".rc-messages");
    var form = panneau.querySelector(".rc-forme");
    var champ = panneau.querySelector(".rc-champ");
    var honeypot = panneau.querySelector('[name="site-web"]');
    var bouton = form.querySelector('button[type="submit"]');
    bouton.style.background = config.couleur;

    var messageAccueilAffiche = false;

    function afficherLigne(role, texte, variante) {
      var ligne = document.createElement("div");
      ligne.className = "rc-msg rc-msg-" + (variante || role);
      ligne.textContent = texte;
      if (role === "user") ligne.style.background = config.couleur;
      zoneMessages.appendChild(ligne);
      zoneMessages.scrollTop = zoneMessages.scrollHeight;
      return ligne;
    }

    function basculerPanneau() {
      panneau.hidden = !panneau.hidden;
      if (!panneau.hidden) {
        if (!messageAccueilAffiche) {
          afficherLigne(
            "assistant",
            "Bonjour ! Une question sur " + config.nom + " ? Je suis là pour vous aider."
          );
          messageAccueilAffiche = true;
        }
        champ.focus();
      }
    }

    bulle.addEventListener("click", basculerPanneau);
    panneau.querySelector(".rc-fermer").addEventListener("click", basculerPanneau);

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var texte = champ.value.trim();
      if (!texte) return;

      // 1. On enregistre + affiche le message du client.
      conversation = ajouterMessage(conversation, "user", texte);
      afficherLigne("user", texte);
      champ.value = "";

      // 2. État d'attente pendant l'appel réseau.
      bouton.disabled = true;
      var attente = afficherLigne("assistant", "…", "attente");

      fetch(config.api + "/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Api-Key": config.cle },
        body: JSON.stringify(construirePayloadChat(conversation, honeypot.value)),
      })
        .then(function (res) {
          if (!res.ok) throw new Error("indisponible");
          return res.json();
        })
        .then(function (corps) {
          attente.remove();
          var reponse = corps && corps.reponse ? corps.reponse : "";
          conversation = ajouterMessage(conversation, "assistant", reponse);
          afficherLigne("assistant", reponse);
        })
        .catch(function () {
          attente.remove();
          afficherLigne(
            "assistant",
            "Désolé, le service est momentanément indisponible. Réessayez dans un instant.",
            "erreur"
          );
        })
        .then(function () {
          bouton.disabled = false;
          champ.focus();
        });
    });
  }

  // --- Export pour les tests node (invisible côté navigateur) -----------------
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { construirePayloadChat, ajouterMessage };
  }
})();
