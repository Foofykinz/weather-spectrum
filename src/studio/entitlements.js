// What a person may do in Studio: capabilities, not plan names. Code asks
// "can this person export video?" (can(ent, 'export.video')), never "is this
// person on Pro?", so plans can change without touching features.
//
// Plans are configuration (PLANS below, or passed in): which capabilities each
// one turns on and its limits. No prices here: prices live with the payment
// provider.
//
// IMPORTANT: in the browser this only decides what is shown and offered. Anyone
// can change their own browser. Everything that costs money or is shared
// (cloud storage, server-side rendering, anything from the server) must be
// checked again on the server with the same module and the server's own record
// of the subscription (docs/entitlements.md).
//
// Existing work is never locked: a project using something a plan no longer
// includes still opens, edits, saves and backs up; only the gated actions
// (for example exporting with your logo) say what they need.

// Every capability: kind 'flag' (on/off) or 'limit' (a number; Infinity = no limit).
export const CAPABILITIES = {
  'export.image': { kind: 'flag', label: 'Save images' },
  'export.video': { kind: 'flag', label: 'Save videos' },
  'export.transparent': { kind: 'flag', label: 'Transparent PNG' },
  'export.batch': { kind: 'flag', label: 'Every shape at once' },
  'export.maxVideoSeconds': { kind: 'limit', label: 'Longest video (seconds)' },
  'brand.kits': { kind: 'limit', label: 'Brand kits' },
  'brand.onExports': { kind: 'flag', label: 'Your logo and colors on what you save' },
  'brand.noCredit': { kind: 'flag', label: 'Without the Weather Spectrum mark' },
  'audio.voiceover': { kind: 'flag', label: 'Record a voiceover' },
  'media.clips': { kind: 'flag', label: 'Your video clips' },
  'stats.templates': { kind: 'flag', label: 'Statistics templates' },
  'forecast.custom': { kind: 'flag', label: 'Your own forecasts' },
  'projects.saved': { kind: 'limit', label: 'Saved projects' },
  'cloud.sync': { kind: 'flag', label: 'Projects on every device' },
  'cloud.storageBytes': { kind: 'limit', label: 'Cloud storage' },
};

// Example configuration, not a decision: the owner sets the real plans (docs/entitlements.md).
export const PLANS = {
  free: {
    name: 'Free',
    grants: {
      'export.image': true,
      'export.video': true,
      'export.maxVideoSeconds': 60,
      'brand.kits': 1,
      'audio.voiceover': true,
      'stats.templates': true,
      'forecast.custom': true,
      'projects.saved': Infinity, // in this browser: costs nothing to keep
    },
  },
  creator: {
    name: 'Creator',
    grants: {
      'export.image': true,
      'export.video': true,
      'export.transparent': true,
      'export.batch': true,
      'export.maxVideoSeconds': 180,
      'brand.kits': 5,
      'brand.onExports': true,
      'brand.noCredit': true,
      'audio.voiceover': true,
      'media.clips': true,
      'stats.templates': true,
      'forecast.custom': true,
      'projects.saved': Infinity,
      'cloud.sync': true,
      'cloud.storageBytes': 10 * 2 ** 30,
    },
  },
};
export const FREE = 'free';

// Subscription states (the provider's words mapped to these): which keep the plan.
// grace: days a failed renewal keeps the plan while the provider retries.
export const STATUS = ['none', 'trialing', 'active', 'past_due', 'canceled', 'expired'];
const DAY = 864e5;

// account: { plan, status, periodEnd (ms), pastDueSince (ms), grants: { capability: value } (one-off, e.g. early access) }
// -> { plan, status, why, caps: { capability: value } }
export function entitlementsFor(account, { plans = PLANS, now = Date.now(), graceDays = 7 } = {}) {
  const a = account && typeof account === 'object' ? account : {};
  const status = STATUS.includes(a.status) ? a.status : 'none';
  let plan = FREE;
  let why = 'no subscription';
  const paid = typeof a.plan === 'string' && a.plan !== FREE && Object.hasOwn(plans, a.plan);
  if (paid) {
    const periodEnd = Number.isFinite(a.periodEnd) ? a.periodEnd : 0;
    if (status === 'active' || status === 'trialing') {
      plan = a.plan;
      why = status;
    } else if (status === 'past_due' && Number.isFinite(a.pastDueSince) && now - a.pastDueSince < graceDays * DAY) {
      plan = a.plan;
      why = 'payment being retried';
    } else if (status === 'canceled' && now < periodEnd) {
      plan = a.plan;
      why = 'canceled, paid until the end of the period';
    } else why = status === 'past_due' ? 'payment failed' : status === 'none' ? 'no subscription' : status;
  } else if (typeof a.plan === 'string' && a.plan !== FREE) why = 'unknown plan';
  const caps = {};
  for (const [k, def] of Object.entries(CAPABILITIES)) caps[k] = def.kind === 'flag' ? false : 0;
  const give = (grants) => {
    for (const [k, v] of Object.entries(grants || {})) {
      const def = CAPABILITIES[k];
      if (!def) continue; // unknown capability: ignored, never a grant
      if (def.kind === 'flag') caps[k] = caps[k] || v === true;
      else if (typeof v === 'number' && v >= 0 && !Number.isNaN(v)) caps[k] = Math.max(caps[k], v);
    }
  };
  give(plans[FREE]?.grants);
  if (plan !== FREE) give(plans[plan].grants);
  give(a.grants); // one-off grants only add
  return { plan, status, why, caps };
}

export const can = (ent, cap) => CAPABILITIES[cap]?.kind === 'flag' && ent?.caps?.[cap] === true;
export const limitOf = (ent, cap) => (CAPABILITIES[cap]?.kind === 'limit' ? (ent?.caps?.[cap] ?? 0) : 0);

// One answer for the interface: -> { ok: true } or { ok: false, cap, need, message }
export function check(ent, cap, amount) {
  const def = CAPABILITIES[cap];
  if (!def) return { ok: false, cap, message: `Unknown capability ${cap}.` };
  if (def.kind === 'flag') return can(ent, cap) ? { ok: true } : { ok: false, cap, message: `${def.label} isn't included in your plan.` };
  const lim = limitOf(ent, cap);
  if ((amount ?? 0) <= lim) return { ok: true };
  return { ok: false, cap, need: amount, message: `${def.label}: your plan allows ${lim === Infinity ? 'any' : lim}, this needs ${amount}.` };
}

// What saving this piece needs, from what it uses. piece: { kind: 'image'|'video', seconds, transparent, batch, brandOnExport, noCredit, clips }
// -> [{ cap, message }] (empty: it can be saved). Opening and editing are never gated.
export function exportNeeds(ent, piece = {}) {
  const asks = [[piece.kind === 'video' ? 'export.video' : 'export.image']];
  if (piece.kind === 'video') asks.push(['export.maxVideoSeconds', Math.ceil(piece.seconds || 0)]);
  if (piece.transparent) asks.push(['export.transparent']);
  if (piece.batch) asks.push(['export.batch']);
  if (piece.brandOnExport) asks.push(['brand.onExports']);
  if (piece.noCredit) asks.push(['brand.noCredit']);
  if (piece.clips) asks.push(['media.clips']);
  return asks.map(([cap, n]) => check(ent, cap, n)).filter((r) => !r.ok).map(({ cap, message }) => ({ cap, message }));
}

// A provider's subscription event -> the account fields above (one mapping, tested; the webhook stores the result).
// Stripe-style statuses shown; Paddle and Lemon Squeezy use close equivalents (docs/entitlements.md).
export function accountFromSubscription(sub, planOfPrice, now = Date.now()) {
  const map = { active: 'active', trialing: 'trialing', past_due: 'past_due', unpaid: 'expired', canceled: 'canceled', incomplete: 'none', incomplete_expired: 'expired', paused: 'expired' };
  const status = map[sub?.status] || 'none';
  return {
    plan: planOfPrice(sub?.priceId) || FREE,
    status,
    periodEnd: Number.isFinite(sub?.currentPeriodEnd) ? sub.currentPeriodEnd * 1000 : 0,
    pastDueSince: status === 'past_due' ? (Number.isFinite(sub?.pastDueSince) ? sub.pastDueSince * 1000 : now) : null,
  };
}
