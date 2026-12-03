// Tests for src/studio/entitlements.js: capabilities from plans and subscription
// states, limits, never-locked existing work, the provider mapping.
// Run: node scripts/test-entitlements.mjs
import assert from 'node:assert/strict';
import { entitlementsFor, can, limitOf, check, exportNeeds, accountFromSubscription, CAPABILITIES, PLANS } from '../src/studio/entitlements.js';

let passed = 0;
const failures = [];
const test = (name, fn) => {
  try {
    fn();
    passed++;
  } catch (err) {
    failures.push(`${name}: ${err.message}`);
  }
};
const NOW = Date.UTC(2026, 11, 3);
const DAY = 864e5;
const ent = (account, o = {}) => entitlementsFor(account, { now: NOW, ...o });

test('no account, garbage, or an unknown plan: the free plan, never more', () => {
  for (const a of [undefined, null, 'creator', [], { plan: 'creator' }, { plan: 'gold', status: 'active' }, { plan: 'creator', status: 'ACTIVE' }, { plan: '__proto__', status: 'active' }, { plan: 'constructor', status: 'active' }]) {
    const e = ent(a);
    assert.equal(e.plan, 'free', JSON.stringify(a));
    assert.equal(can(e, 'brand.onExports'), false);
    assert.equal(limitOf(e, 'brand.kits'), PLANS.free.grants['brand.kits']);
  }
});

test('active and trialing get the plan; every capability has a value', () => {
  for (const status of ['active', 'trialing']) {
    const e = ent({ plan: 'creator', status });
    assert.equal(e.plan, 'creator');
    assert.equal(can(e, 'brand.onExports'), true);
    assert.equal(limitOf(e, 'cloud.storageBytes'), 10 * 2 ** 30);
    assert.deepEqual(Object.keys(e.caps).sort(), Object.keys(CAPABILITIES).sort());
  }
});

test('a failed payment keeps the plan for the grace period, then not', () => {
  assert.equal(ent({ plan: 'creator', status: 'past_due', pastDueSince: NOW - 3 * DAY }).plan, 'creator');
  const late = ent({ plan: 'creator', status: 'past_due', pastDueSince: NOW - 8 * DAY });
  assert.equal(late.plan, 'free');
  assert.equal(late.why, 'payment failed');
  assert.equal(ent({ plan: 'creator', status: 'past_due' }).plan, 'free', 'no start date: no grace');
});

test('canceled keeps the plan until the paid period ends; expired is free', () => {
  assert.equal(ent({ plan: 'creator', status: 'canceled', periodEnd: NOW + DAY }).plan, 'creator');
  assert.equal(ent({ plan: 'creator', status: 'canceled', periodEnd: NOW - 1 }).plan, 'free');
  assert.equal(ent({ plan: 'creator', status: 'expired', periodEnd: NOW + DAY }).plan, 'free');
});

test('one-off grants only add, and only known capabilities with valid values', () => {
  const e = ent({ grants: { 'brand.kits': 3, 'export.batch': true, 'made.up': true, 'export.transparent': 'yes', 'cloud.storageBytes': -5 } });
  assert.equal(limitOf(e, 'brand.kits'), 3);
  assert.equal(can(e, 'export.batch'), true);
  assert.equal(can(e, 'export.transparent'), false, 'only the exact boolean true');
  assert.equal(limitOf(e, 'cloud.storageBytes'), 0);
  assert.equal('made.up' in e.caps, false);
  const lower = ent({ plan: 'creator', status: 'active', grants: { 'brand.kits': 1 } });
  assert.equal(limitOf(lower, 'brand.kits'), 5, 'a grant never lowers the plan');
});

test('plans are configuration: a different set changes capabilities without code', () => {
  const plans = { free: { grants: { 'export.image': true } }, pro: { grants: { 'export.video': true, 'export.maxVideoSeconds': 600 } } };
  const e = ent({ plan: 'pro', status: 'active' }, { plans });
  assert.equal(can(e, 'export.video'), true);
  assert.equal(can(e, 'export.image'), true, 'the free grants are always included');
  assert.equal(limitOf(e, 'export.maxVideoSeconds'), 600);
  assert.equal(can(ent({}, { plans }), 'export.video'), false);
});

test('checks say what is missing; limits compare amounts; Infinity is no limit', () => {
  const free = ent({});
  assert.deepEqual(check(free, 'export.image'), { ok: true });
  assert.match(check(free, 'export.transparent').message, /Transparent PNG isn't included/);
  assert.equal(check(free, 'export.maxVideoSeconds', 60).ok, true);
  assert.match(check(free, 'export.maxVideoSeconds', 61).message, /allows 60, this needs 61/);
  assert.equal(check(free, 'projects.saved', 1e9).ok, true);
  assert.equal(check(free, 'nope').ok, false);
  assert.equal(can(free, 'brand.kits'), false, 'a limit is not a flag');
});

test('saving a piece: what it needs, listed; opening and editing are never gated', () => {
  const free = ent({});
  assert.deepEqual(exportNeeds(free, { kind: 'image' }), []);
  const needs = exportNeeds(free, { kind: 'video', seconds: 90.2, brandOnExport: true, clips: true });
  assert.deepEqual(needs.map((n) => n.cap), ['export.maxVideoSeconds', 'brand.onExports', 'media.clips']);
  assert.deepEqual(exportNeeds(ent({ plan: 'creator', status: 'active' }), { kind: 'video', seconds: 90, brandOnExport: true, clips: true, transparent: true, batch: true, noCredit: true }), []);
  assert.equal(Object.keys(CAPABILITIES).some((k) => /^(open|edit)/.test(k)), false, 'no capability gates opening or editing');
});

test("the provider's subscription maps to account fields (Stripe-style statuses)", () => {
  const plan = (price) => ({ price_creator_monthly: 'creator' })[price];
  assert.deepEqual(accountFromSubscription({ status: 'active', priceId: 'price_creator_monthly', currentPeriodEnd: 1800000000 }, plan, NOW), { plan: 'creator', status: 'active', periodEnd: 1800000000000, pastDueSince: null });
  assert.equal(accountFromSubscription({ status: 'past_due', priceId: 'price_creator_monthly' }, plan, NOW).pastDueSince, NOW);
  for (const s of ['unpaid', 'incomplete_expired', 'paused']) assert.equal(accountFromSubscription({ status: s, priceId: 'price_creator_monthly' }, plan).status, 'expired');
  assert.equal(accountFromSubscription({ status: 'active', priceId: 'price_unknown' }, plan).plan, 'free', 'an unknown price is no plan');
  assert.equal(accountFromSubscription(null, plan).status, 'none');
  // Round trip: a canceled subscription still paid up keeps the plan.
  const acc = accountFromSubscription({ status: 'canceled', priceId: 'price_creator_monthly', currentPeriodEnd: NOW / 1000 + 86400 }, plan, NOW);
  assert.equal(ent(acc).plan, 'creator');
});

console.log(`${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log(`FAIL ${f}`);
process.exit(failures.length ? 1 : 0);
