// Tests du cœur du widget chat (payload + historique) — node:test, zéro dépendance.
// Lancer : node --test tests/chat-widget.test.js
const { test } = require("node:test");
const assert = require("node:assert/strict");

const { construirePayloadChat, ajouterMessage } = require("../chat.js");

test("construirePayloadChat : structure { messages, 'site-web' } + honeypot vide par défaut", () => {
  const messages = [{ role: "user", content: "Bonjour" }];
  const p = construirePayloadChat(messages);
  assert.deepEqual(p.messages, messages);
  assert.equal(p["site-web"], "");
});

test("construirePayloadChat : le honeypot rempli est transmis au backend", () => {
  const p = construirePayloadChat([{ role: "user", content: "x" }], "http://spam.com");
  assert.equal(p["site-web"], "http://spam.com"); // c'est le backend qui piège
});

test("ajouterMessage : ajoute un message avec le bon rôle et contenu", () => {
  const conv = ajouterMessage([], "user", "Bonjour");
  assert.equal(conv.length, 1);
  assert.deepEqual(conv[0], { role: "user", content: "Bonjour" });
});

test("ajouterMessage : immuable — ne modifie pas le tableau d'origine", () => {
  const origine = [{ role: "user", content: "un" }];
  const suite = ajouterMessage(origine, "assistant", "deux");
  assert.equal(origine.length, 1); // inchangé
  assert.equal(suite.length, 2);
  assert.notEqual(origine, suite);
});

test("ajouterMessage : plafonne aux 20 derniers messages", () => {
  let conv = [];
  for (let i = 0; i < 25; i += 1) {
    conv = ajouterMessage(conv, i % 2 === 0 ? "user" : "assistant", "msg " + i);
  }
  assert.equal(conv.length, 20);
  // Les plus anciens sont tombés : le premier conservé est "msg 5".
  assert.equal(conv[0].content, "msg 5");
  assert.equal(conv[conv.length - 1].content, "msg 24");
});
