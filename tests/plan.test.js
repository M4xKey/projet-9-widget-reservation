// Tests du cœur "plan de salle" du widget (v3) — node:test, zéro dépendance.
const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  construirePayload,
  formaterSupplement,
  etatTable,
  recapTable,
  construireSvgPlan,
  TEXTES,
} = require("../widget.js");

const T = TEXTES.restaurant;

const TABLE_LIBRE = {
  id: 3,
  nom: "12",
  zone: "Terrasse",
  capacite: 4,
  x: 2,
  y: 1,
  largeur: 1,
  hauteur: 1,
  forme: "carre",
  supplementEuros: 8,
  libre: true,
};

// ============================== format supplément ===============================
test("formaterSupplement : 0 → vide, entier → '+8 €', décimal → '+8,50 €'", () => {
  assert.equal(formaterSupplement(0), "");
  assert.equal(formaterSupplement(8), "+8 €");
  assert.equal(formaterSupplement(8.5), "+8,50 €");
});

// ============================== état d'une table ================================
test("etatTable : choisie / occupée / trop petite / libre", () => {
  assert.equal(etatTable(TABLE_LIBRE, 2, 3), "choisie"); // id 3 sélectionné
  assert.equal(etatTable({ ...TABLE_LIBRE, libre: false }, 2, null), "occupee");
  assert.equal(etatTable(TABLE_LIBRE, 6, null), "trop-petite"); // capacité 4 < 6
  assert.equal(etatTable(TABLE_LIBRE, 4, null), "libre");
  // une table occupée reste "choisie" si elle est la sélection (cohérence UI)
  assert.equal(etatTable({ ...TABLE_LIBRE, libre: false }, 2, 3), "choisie");
});

// ============================== récap ===========================================
test("recapTable : peu importe, table sans supplément, table avec supplément", () => {
  assert.equal(recapTable(null, "sur_place", T), T.peuImporte);
  assert.equal(
    recapTable({ ...TABLE_LIBRE, supplementEuros: 0 }, "sur_place", T),
    "Table 12 · Terrasse"
  );
  assert.match(recapTable(TABLE_LIBRE, "sur_place", T), /\+8 € \(à régler sur place\)/);
  assert.match(
    recapTable(TABLE_LIBRE, "en_ligne", T),
    /\+8 € \(payable en ligne après confirmation\)/
  );
});

// ============================== SVG =============================================
test("construireSvgPlan : viewBox aux bonnes dimensions, une forme par table", () => {
  const plan = { colonnes: 12, lignes: 8 };
  const tables = [
    TABLE_LIBRE,
    { ...TABLE_LIBRE, id: 4, nom: "R1", forme: "rond", x: 5, libre: false, supplementEuros: 0 },
  ];
  const svg = construireSvgPlan(plan, tables, 2, 3, "#8a4d1f");
  assert.match(svg, /viewBox="0 0 552 368"/); // 12*46 x 8*46
  assert.ok(svg.includes('data-table-id="3"'));
  assert.ok(svg.includes('data-table-id="4"'));
  assert.ok(svg.includes("<ellipse")); // la table ronde
  assert.ok(svg.includes("<rect")); // la table carrée
  // la table choisie (id 3) est peinte à la couleur, la ronde occupée est en tirets
  assert.ok(svg.includes('fill="#8a4d1f"'));
  assert.ok(svg.includes("stroke-dasharray"));
});

test("construireSvgPlan : une table occupée n'est jamais sélectionnable (pas de tabindex)", () => {
  const plan = { colonnes: 4, lignes: 4 };
  const occupee = { ...TABLE_LIBRE, id: 9, nom: "X", x: 0, y: 0, libre: false };
  const svg = construireSvgPlan(plan, [occupee], 2, null, "#000");
  const bloc = svg.slice(svg.indexOf('data-table-id="9"'));
  assert.ok(!/tabindex/.test(bloc.slice(0, bloc.indexOf("</g>"))));
});

// ============================== payload =========================================
test("construirePayload : tableId inclus si choisi, absent sinon (peu importe)", () => {
  const base = {
    nom: "Paul",
    email: "paul@exemple.fr",
    nbPersonnes: "4",
    dateDebut: "2026-07-20",
    creneauIso: "2026-07-20T17:30:00.000Z",
  };
  assert.equal(construirePayload(base, "restaurant").tableId, undefined);
  assert.equal(construirePayload({ ...base, tableId: "3" }, "restaurant").tableId, 3);
});
