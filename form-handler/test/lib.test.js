'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { validateFields, renderTemplate, buildCf7Mail } = require('../lib');
const sites = require('../sites.json');
const intro = require('../forms/sophinvest-531.json');
const law = require('../forms/law-547.json');

test('required and email validation use the form messages', () => {
  const inv = validateFields(intro.fields, { 'sender-email': 'nope' }, intro.messages);
  const names = inv.map((i) => i.name);
  assert.ok(names.includes('sender-name') && names.includes('member1-email') && names.includes('intro-note'));
  assert.strictEqual(inv.find((i) => i.name === 'sender-email').message, intro.messages.invalid_email);
});

test('exclude_blank drops empty optional member lines', () => {
  const posted = { 'sender-name': 'A', 'bank-name': 'B', 'sender-email': 'a@b.co', 'member1-name': 'M1', 'member1-email': 'm1@b.co', 'member2-name': '', 'member2-email': '', 'member3-name': '', 'member3-email': '', 'intro-note': 'hi' };
  const body = renderTemplate(intro.mail.body, posted, true);
  assert.match(body, /1\. M1 -- m1@b\.co/);
  assert.doesNotMatch(body, /2\. /);
});

test('mail uses the forced From address, Reply-To and recipient of the site', () => {
  const posted = { company: 'Acme', name: 'Pat', 'email-664': 'pat@acme.co' };
  const m = buildCf7Mail(law, sites.law, posted, '');
  assert.strictEqual(m.from.address, 'nathalie@gottschalk.law');
  assert.strictEqual(m.from.name, 'Pat');
  assert.strictEqual(m.to, 'nathalie@gottschalk.law');
  assert.strictEqual(m.subject, 'PERM intake form from Acme');
});

test('test recipient override replaces the real recipient', () => {
  const m = buildCf7Mail(intro, sites.sophinvest, { 'sender-email': 'a@b.co' }, 'jean@sophinvest.com');
  assert.strictEqual(m.to, 'jean@sophinvest.com');
  assert.strictEqual(m.replyTo, 'a@b.co');
});
