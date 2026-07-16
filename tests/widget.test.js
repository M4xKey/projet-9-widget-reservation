// Tests du cœur du widget (validation + payload) — node:test, zéro dépendance.
// Lancer : node --test tests/widget.test.js
const { test } = require("node:test");
const assert = require("node:assert/strict");

const { validerChamps, construirePayload, TEXTES } = require("../widget.js");

const MAINTENANT = new Date("2026-07-15T12:00:00Z");

const HEBERGEMENT_OK = {
  nom: "Marie",
  email: "marie@exemple.fr",
  nbPersonnes: "2",
  dateDebut: "2026-08-10",
  dateFin: "2026-08-14",
};

const RESTAURANT_OK = {
  nom: "Paul",
  email: "paul@exemple.fr",
  nbPersonnes: "4",
  dateDebut: "2026-07-20",
  heure: "19:30",
};

test("validerChamps : hébergement et restaurant valides → aucune erreur", () => {
  assert.deepEqual(validerChamps(HEBERGEMENT_OK, "hebergement", MAINTENANT), []);
  assert.deepEqual(validerChamps(RESTAURANT_OK, "restaurant", MAINTENANT), []);
});

test("validerChamps : détecte chaque champ manquant ou incohérent", () => {
  const cas = [
    [{ ...HEBERGEMENT_OK, nom: " " }, "hebergement", /nom/],
    [{ ...HEBERGEMENT_OK, email: "x" }, "hebergement", /email/],
    [{ ...HEBERGEMENT_OK, nbPersonnes: "" }, "hebergement", /personnes/],
    [{ ...HEBERGEMENT_OK, dateDebut: "" }, "hebergement", /date est requise/],
    [{ ...HEBERGEMENT_OK, dateDebut: "2026-07-01" }, "hebergement", /passée/],
    [{ ...HEBERGEMENT_OK, dateFin: "" }, "hebergement", /départ/],
    [{ ...HEBERGEMENT_OK, dateFin: "2026-08-09" }, "hebergement", /après/],
    [{ ...RESTAURANT_OK, heure: "" }, "restaurant", /heure/i],
  ];
  for (const [valeurs, mode, motif] of cas) {
    const erreurs = validerChamps(valeurs, mode, MAINTENANT);
    assert.ok(
      erreurs.some((e) => motif.test(e)),
      `attendu une erreur ${motif} pour ${JSON.stringify(valeurs).slice(0, 60)} — reçu : ${erreurs}`
    );
  }
});

test("construirePayload : hébergement → dates ISO, type et honeypot vide", () => {
  const p = construirePayload({ ...HEBERGEMENT_OK, telephone: " 0600000000 " }, "hebergement");
  assert.equal(p.type, "hebergement");
  assert.equal(p.nbPersonnes, 2);
  assert.equal(p.telephone, "0600000000");
  assert.match(p.dateDebut, /^2026-08-10T/);
  assert.match(p.dateFin, /^2026-08-14T/);
  assert.equal(p["site-web"], "");
});

test("construirePayload : restaurant → date+heure combinées, pas de dateFin", () => {
  const p = construirePayload(RESTAURANT_OK, "restaurant");
  assert.equal(p.dateFin, undefined);
  // 19:30 heure locale → l'ISO correspond bien au même instant
  assert.equal(new Date(p.dateDebut).getTime(), new Date("2026-07-20T19:30").getTime());
});

test("construirePayload : le honeypot rempli par un robot est transmis au backend", () => {
  const p = construirePayload({ ...HEBERGEMENT_OK, "site-web": "http://spam.com" }, "hebergement");
  assert.equal(p["site-web"], "http://spam.com"); // c'est le backend qui piège
});

test("TEXTES : les deux modes ont leurs libellés", () => {
  assert.ok(TEXTES.hebergement.titre && TEXTES.restaurant.titre);
  assert.notEqual(TEXTES.hebergement.dateDebut, TEXTES.restaurant.nbPersonnes);
});

// ============================== v2 : créneaux & mode rdv =========================

const { etatCreneau } = require("../widget.js");

const RDV_OK = {
  nom: "Léa",
  email: "lea@exemple.fr",
  nbPersonnes: "1",
  dateDebut: "2026-07-20",
  heure: "10:00",
};

test("validerChamps : rdv valide (heure libre) → aucune erreur", () => {
  assert.deepEqual(validerChamps(RDV_OK, "rdv", MAINTENANT), []);
});

test("validerChamps avec créneaux : exige un créneau choisi, plus d'heure libre", () => {
  const sansCreneau = { ...RESTAURANT_OK, heure: "" };
  const erreurs = validerChamps(sansCreneau, "restaurant", MAINTENANT, true);
  assert.ok(erreurs.some((e) => /créneau/.test(e)));
  assert.ok(!erreurs.some((e) => /heure/i.test(e))); // l'heure n'est plus exigée

  const avecCreneau = { ...sansCreneau, creneauIso: "2026-07-20T17:30:00.000Z" };
  assert.deepEqual(validerChamps(avecCreneau, "restaurant", MAINTENANT, true), []);
});

test("construirePayload : le créneau choisi devient dateDebut tel quel", () => {
  const p = construirePayload(
    { ...RESTAURANT_OK, heure: "", creneauIso: "2026-07-20T17:30:00.000Z" },
    "restaurant"
  );
  assert.equal(p.dateDebut, "2026-07-20T17:30:00.000Z");
});

test("construirePayload : rdv → pas de dateFin, type rdv", () => {
  const p = construirePayload(RDV_OK, "rdv");
  assert.equal(p.type, "rdv");
  assert.equal(p.dateFin, undefined);
});

test("etatCreneau : libre / insuffisant / complet", () => {
  assert.equal(etatCreneau({ restant: 10 }, 4), "libre");
  assert.equal(etatCreneau({ restant: 2 }, 4), "insuffisant");
  assert.equal(etatCreneau({ restant: 0 }, 1), "complet");
});

test("TEXTES : le mode rdv a ses libellés", () => {
  assert.ok(TEXTES.rdv.titre && TEXTES.rdv.heure && TEXTES.rdv.bouton);
});
