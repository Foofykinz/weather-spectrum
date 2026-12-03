import { launch } from './cdp.mjs';
import { rmSync } from 'node:fs';
const OUT = process.argv[2];
const results = [];
const ok = (n, c, d = '') => results.push(`${c ? 'PASS' : 'FAIL'} ${n}${d ? ` (${d})` : ''}`);
rmSync(`${OUT}/profile-seo`, { recursive: true, force: true });
for (const mobile of [false, true]) {
  const b = await launch({ profile: `${OUT}/profile-seo${mobile ? 'm' : ''}`, port: mobile ? 9353 : 9352, mobile });
  const tag = mobile ? 'phone' : 'desktop';
  try {
    await b.goto((process.env.BASE || 'http://127.0.0.1:5199') + '/custom-forecast-map-maker');
    await b.waitFor(`document.querySelector('h1')?.textContent === 'Custom weather forecast map maker'`);
    await b.sleep(800);
    ok(`${tag}: landing page renders, images load`, await b.eval(`[...document.querySelectorAll('main img, img')].filter(i => i.src.includes('custom-')).every(i => i.complete && i.naturalWidth === 720)`));
    ok(`${tag}: no sideways scrolling`, await b.eval(`document.documentElement.scrollWidth <= window.innerWidth + 1`), await b.eval(`document.documentElement.scrollWidth + ' / ' + window.innerWidth`));
    ok(`${tag}: page title`, (await b.eval(`document.title`)).startsWith('Custom Weather Forecast Map Maker'));
    await b.shot(`${OUT}/seo-${tag}.png`);
    await b.eval(`[...document.querySelectorAll('a')].find(a => a.textContent.trim() === 'Make a snowfall map').click()`);
    await b.waitFor(`!!window.__fx?.getDoc()`, 20000);
    await b.sleep(500);
    ok(`${tag}: "Make a snowfall map" opens the snowfall template in the Studio`, await b.eval(`__fx.getDoc().kind === 'fSnow' && [...document.querySelectorAll('[role=tab]')].find(t => t.getAttribute('aria-selected') === 'true').getAttribute('aria-label') === 'Custom forecasts'`));
    await b.goto((process.env.BASE || 'http://127.0.0.1:5199') + '/weather-graphics');
    await b.waitFor(`!!document.querySelector('h1')`);
    await b.sleep(600);
    ok(`${tag}: weather graphics page shows the forecast section and links`, await b.eval(`document.body.innerText.includes('Draw your own weather forecast') && !!document.querySelector('a[href="/custom-forecast-map-maker"]') && document.body.innerText.includes('Three ways to make a graphic')`));
    ok(`${tag}: weather graphics page, no sideways scrolling`, await b.eval(`document.documentElement.scrollWidth <= window.innerWidth + 1`));
    await b.shot(`${OUT}/wg-${tag}.png`);
    const errs = b.errors.filter((e) => !String(e).includes('OneSignal'));
    ok(`${tag}: no page errors`, !errs.length, errs[0] || '');
  } catch (e) {
    results.push(`FAIL ${tag} crashed: ${e.message}`);
  } finally {
    b.close();
  }
}
console.log(results.join('\n'));
