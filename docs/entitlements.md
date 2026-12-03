# Subscriptions and entitlements

Milestone 5 of docs/commercial-readiness-plan.md, December 3, 2026. The entitlement module is built and tested (src/studio/entitlements.js, scripts/test-entitlements.mjs 9/9) but **wired to nothing**: no feature is gated today, no provider account exists, no billing is live. Plans in the module are an example configuration, not a decision.

## The module

- **Capabilities, not plans.** Features ask `can(ent, 'export.video')` or `check(ent, 'export.maxVideoSeconds', 90)`, never "is this Pro". The capability list is `CAPABILITIES` (15 today: exports, branding, audio, clips, statistics, custom forecasts, saved projects, cloud sync and storage).
- **Plans are configuration:** `{ planId: { name, grants: { capability: true | number } } }`. The free plan's grants are always included; a paid plan adds; one-off `grants` on an account (early access, a partner) only add.
- **Subscription state to plan** (`entitlementsFor`): `active` and `trialing` get the plan; `past_due` keeps it for a grace period (7 days by default) while the provider retries; `canceled` keeps it until the paid period ends; everything else is free. Garbage, unknown plans and unknown capabilities give the free plan, never more (tested, including `__proto__` and `constructor` as plan names).
- **Saving vs working:** `exportNeeds(ent, piece)` lists what saving a piece needs. Nothing gates opening, editing, saving in the browser or backing up.
- **Provider mapping in one place:** `accountFromSubscription(sub, planOfPrice)` maps the provider's subscription (Stripe-style statuses) to the stored account fields.

## The limit of client-side enforcement

Studio runs in the person's browser. Anything checked only there can be switched off by anyone with the developer tools. So:

| What | Where it must be enforced |
|---|---|
| Cloud storage, sync, anything stored or served by us | **Server** (the Studio Worker reads the account from its own D1 record, written only by the webhook; never from the browser) |
| Server-side rendering or anything costing us per use | **Server** |
| Exports made in the browser (images, video), brand on exports | Browser only: deterrence, not security. Acceptable for a low-price product; the honest framing is that the paid plan is support for the work, not DRM |
| Statistics data files, official products | Not gated (public data; gating them would also hurt SEO) |

The same module runs on the server (it has no DOM or storage), so the browser and the Worker can't disagree about what a plan includes.

## Policy for existing work

1. A project that uses something the person's plan no longer includes **opens, edits, saves and backs up** as before. Only saving the finished image or video asks for what it needs, naming it ("Your logo and colors on what you save isn't included in your plan").
2. Downgrading never deletes anything. Cloud copies over the new plan's storage limit stay readable and downloadable for 90 days; new uploads are refused until under the limit.
3. Brand kits over the limit stay; the person picks which ones are active.
4. Free-plan features available before launch stay free for work made before launch (grandfathered by a one-off grant, `grants`), so nobody's existing pieces become unsaveable overnight. **Owner decision.**

## Provider evaluation (no account created; rates to verify)

| | Stripe Billing | Paddle | Lemon Squeezy |
|---|---|---|---|
| Model | Payment processor: you are the seller | Merchant of record: they sell, handle sales tax / VAT and invoices | Merchant of record (owned by Stripe since 2024) |
| Fees (published, verify) | About 2.9% + 30¢ per US card charge, plus a Billing percentage | About 5% + 50¢ | About 5% + 50¢ |
| Sales tax / VAT | Your responsibility (Stripe Tax is an add-on) | Included | Included |
| Customer portal, dunning | Yes | Yes | Yes |
| Fit for a solo owner selling worldwide at a low price | Lowest fees, most work and tax liability | Least tax work; higher fee per small charge | Least tax work; simplest setup |

At a low monthly price the fixed per-charge fee dominates: a $1.99 charge loses about 36¢ to Stripe or about 60¢ to a merchant of record. **Recommendation:** annual plans (or a higher monthly price) whatever the provider, and a merchant of record (Paddle or Lemon Squeezy) unless the owner wants to handle sales tax registration. **Owner decision.**

## Webhooks (design; not built, no provider credentials)

```
POST /billing/webhook   (the Studio Worker)
  1. Verify the provider's signature on the raw body with the webhook secret (a Worker secret); reject otherwise.
  2. Idempotency: store the event id in D1 (unique); a repeat is answered 200 and ignored.
  3. Ordering: events can arrive out of order. Fetch the subscription's current state from the provider's API
     instead of trusting the event body, then write accountFromSubscription(...) with the provider's updated time;
     an older write never replaces a newer one.
  4. Map customer -> account by the customer id stored at checkout (checkout carries the Clerk user id as metadata).
  5. Answer 200 quickly; anything slow goes to a queue (Cloudflare Queues) or ctx.waitUntil.
```

Events to handle (Stripe names; Paddle and Lemon Squeezy have equivalents): `checkout.session.completed`, `customer.subscription.created / updated / deleted`, `invoice.payment_failed` (sets `pastDueSince`), `invoice.paid`. Tests use the provider's test mode and its CLI to replay events; **never live keys in development**.

Lifecycle: trial (optional) -> active -> renewal; failure -> past_due (grace, provider retries, email from the provider) -> expired; cancel -> active until period end -> expired; refund -> provider event -> expired at once (owner policy). Resubscribing restores the plan; nothing was deleted.

## SEO

- Public pages (forecast posts, graphics, tornado season, event pages, warnings) stay free, indexable and unchanged; they are what brings people to Studio.
- Studio stays noindex. Pricing and plan pages, when made, are ordinary public pages.
- No content gated behind sign-in for crawlers or people (no cloaking); a paid feature is described on its public page.

## Approval needed

Plans and what each includes; prices; provider; trial length; grace period; refund policy; grandfathering rule; terms of service and privacy policy; tax registration if Stripe.
