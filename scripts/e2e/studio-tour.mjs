// Studio's editor tour (since the creative experience work, opened from Learn > "A tour of the
// editor"; the home screen offers the hands-on intro to new visitors instead). Every card lights
// up the part it's about (desktop) or sits in the middle (phone), always
// fully on screen; Next, Back, Skip, Esc and the arrow keys; seen is
// remembered; "Tour" shows it again; Studio's own keys stay out of it.
// node scripts/e2e/studio-tour.mjs <scratch>   (dev server on 5199)
import { launch } from './cdp.mjs';
import { rmSync, writeFileSync } from 'node:fs';

const OUT = process.argv[2];
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const results = [];
const ok = (name, cond, detail = '') => results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);

for (const mobile of [false, true]) {
  const tag = mobile ? 'phone' : 'desktop';
  const profile = `${OUT}/profile-tour-${tag}`;
  rmSync(profile, { recursive: true, force: true });
  const b = await launch({ profile, port: mobile ? 9453 : 9451, tour: true, mobile, ...(mobile ? { width: 390, height: 844 } : { width: 1500, height: 950 }) });
  const shot = async (name) => {
    const r = await b.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`${OUT}/tour-${tag}-${name}.png`, Buffer.from(r.data, 'base64'));
  };
  const card = () =>
    b.eval(`(() => { const d = document.querySelector('[role=dialog][aria-label="Studio tour"]'); if (!d) return null; const c = d.querySelector('.ws-tour-pop'); const r = c.getBoundingClientRect(); const s = d.querySelector('.ws-tour-spot'); const btns = [...c.querySelectorAll('button')].filter(x => x.offsetHeight); const oneLine = btns.every(x => x.offsetHeight < 44); return { kicker: c.querySelector('p').firstChild.textContent, title: c.querySelector('h2').innerText, inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, spot: !!s, oneLine, focus: document.activeElement?.textContent?.trim() }; })()`);
  const click = (text) => b.eval(`[...document.querySelectorAll('[aria-label="Studio tour"] button')].find(x => x.textContent.trim() === ${JSON.stringify(text)}).click()`);
  try {
    const openTour = async () => {
      await b.eval(`document.querySelector('button[aria-label="Learn"]').click()`);
      await b.waitFor(`!!document.querySelector('[aria-label="Learn Studio"]')`, 10000).catch(() => {});
      await b.eval(`[...document.querySelectorAll('[aria-label="Learn Studio"] button')].find(x => x.textContent.includes('A tour of the editor')).click()`);
      await b.waitFor(`!!document.querySelector('[aria-label="Studio tour"]')`, 15000).catch(() => {});
      await b.sleep(500);
    };
    await b.goto(`${BASE}/studio`);
    await b.sleep(2500);
    ok(`${tag}: the tour doesn't cover the editor on its own (the home screen has the intro)`, !(await b.eval(`!!document.querySelector('[aria-label="Studio tour"]')`)));
    await openTour();
    const first = await card();
    ok(`${tag}: Learn opens the tour`, !!first && /Welcome/i.test(first.kicker), JSON.stringify(first));
    ok(`${tag}: the first button has the focus`, first?.focus === 'Show me around', first?.focus);
    await shot('0');
    const seen = [];
    for (let i = 1; i < 9; i++) {
      await click(i === 1 ? 'Show me around' : 'Next');
      await b.sleep(450);
      const c = await card();
      seen.push(c);
      if (i <= 2 || i === 7 || i === 8) await shot(String(i));
    }
    const topics = seen.slice(0, 7).map((c) => c?.kicker);
    ok(`${tag}: seven topic cards in order`, JSON.stringify(topics) === JSON.stringify(['Getting started', 'Customize anything', 'Create your own forecast', 'Historical content', 'Video production', 'Branding and templates', 'Saving and exporting']), topics.join(' / '));
    ok(`${tag}: buttons fit on one line`, seen.every((c) => c?.oneLine));
    ok(`${tag}: every card is fully on screen`, seen.every((c) => c?.inside), seen.map((c) => (c?.inside ? 1 : 0)).join(''));
    if (!mobile) ok('desktop: each topic lights up its part of Studio', seen.slice(0, 7).every((c) => c.spot), seen.slice(0, 7).map((c) => (c.spot ? 1 : 0)).join(''));
    else ok('phone: cards sit in the middle, over a plain dim', seen.every((c) => !c.spot));
    ok(`${tag}: the last card ends it`, /ready/i.test(seen[7]?.kicker || ''), seen[7]?.kicker);
    // Back and the arrow keys.
    await click('Back');
    await b.sleep(300);
    ok(`${tag}: Back goes back`, (await card())?.kicker === 'Saving and exporting');
    await b.key('ArrowRight');
    await b.sleep(300);
    ok(`${tag}: the right arrow goes on`, /ready/i.test((await card())?.kicker || ''));
    await click('Start creating');
    await b.sleep(300);
    ok(`${tag}: "Start creating" closes it and it's remembered`, !(await card()) && (await b.eval(`localStorage.getItem('ws.studio.tour.v1')`)) === 'true');
    await b.goto(`${BASE}/studio`);
    await b.sleep(2000);
    ok(`${tag}: not shown again on its own`, !(await card()));
    if (!mobile) {
      // Learn shows it again; Esc skips; keys don't reach Studio's editor while it's open.
      await openTour();
      ok('desktop: Learn shows it again', !!(await card()));
      await b.key('ArrowRight');
      await b.sleep(300);
      ok('desktop: keys go to the tour', (await card())?.kicker === 'Getting started');
      await b.key('Escape');
      await b.sleep(300);
      ok('desktop: Esc skips it', !(await card()));
    }
    const errs = b.errors.filter((e) => !String(e).includes('OneSignal'));
    ok(`${tag}: no page errors`, errs.length === 0, errs.slice(0, 2).join(' | '));
  } catch (err) {
    results.push(`FAIL ${tag} crashed: ${err.stack || err.message}`);
  } finally {
    b.close();
  }
}
console.log(results.join('\n'));
