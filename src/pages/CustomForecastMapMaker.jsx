import React from 'react';
import { Link } from 'react-router-dom';
import { FORECAST_TEMPLATES } from '../studio/forecast/model.js';
import { CUSTOM_FORECAST_FAQ as FAQ } from '../seo/customForecastFaq';

// Landing page for the Studio's custom forecasts: drawing your own forecast
// map. Everything described here is in the Studio today. The example images
// are sample drawings made with the tool, and each one says so on the image.

const S = '/examples/studio';
const EXAMPLES = [
  {
    src: `${S}/custom-snowfall.webp`,
    alt: 'Sample snowfall forecast map made with the custom forecast map maker: nested snowfall areas from a trace to 12 inches or more across the Midwest, with a legend, marked as a sample drawing.',
    caption: 'Snowfall accumulation: nested smooth contours, each a snowfall category, with the legend built from them.',
  },
  {
    src: `${S}/custom-severe-outlook.webp`,
    alt: 'Sample severe weather outlook made with the tool: low, elevated, significant and high threat areas over the southern Plains and a storm motion arrow, marked as a sample drawing.',
    caption: 'Severe weather outlook: your own threat levels and colors, plus a storm motion arrow with its speed.',
  },
  {
    src: `${S}/custom-surface-map.webp`,
    alt: 'Sample surface weather map made with the tool: cold, warm and occluded fronts, a dryline, an isobar, high and low pressure centers and temperatures, marked as a sample drawing.',
    caption: 'Surface analysis: fronts, a dryline, isobars, high and low pressure centers and temperatures, with the key drawn for you.',
  },
];

const STEPS = [
  ['Pick a template or a blank map', 'Severe weather outlook, tornado, hail or wind chances, snowfall, ice, rainfall, flash flood risk, temperatures, storm timing, surface analysis, winter precipitation type, or an empty map.'],
  ['Frame your area', 'Pick a region, search for a city, or scroll and drag to zoom in on your coverage area. The same area is framed in every size you save.'],
  ['Draw your forecast', 'Click around an area or draw it freehand, sketch smooth contours, and add lines, fronts, arrows, labels and points. Every shape is stored as a real place on the map.'],
  ['Set your categories and times', 'Choose what each color means, the issue time and when the forecast is valid, with the time zone. The legend builds itself from what you drew.'],
  ['Brand it and save it', 'Your logo, name and colors from a brand kit, then save the image in portrait, square, story or landscape, or every size at once.'],
];

const FEATURES = [
  {
    title: 'Drawing tools made for forecasts',
    text: 'Areas by clicking or freehand, smooth contours, lines, arrows, circles with a real radius in miles, points and labels. Drag points to reshape, drag an edge to add a point, and undo anything. Shapes stay on the right place when you zoom, pan or change the image size.',
  },
  {
    title: 'Fronts and surface analysis',
    text: 'Cold, warm, stationary and occluded fronts, drylines, troughs and isobars, with their symbols spaced along the line and a switch for which side they face. High and low pressure centers, temperatures, wind and storm motion arrows.',
  },
  {
    title: 'Categories and a legend that matches the map',
    text: 'Snowfall ranges, rainfall amounts, ice, chances in percent, threat levels, temperatures or arrival times, with your labels, ranges, units and colors. Change a category and every area in it changes. Where areas overlap, the higher category shows, exactly in its legend color.',
  },
  {
    title: 'Clearly your own forecast',
    text: 'Every image says "Independent forecast" or "Forecast by" your name, with the issue and valid times and the time zone. Those lines are always on top, so a logo or box can never cover them. The source credit also notes that it is not a National Weather Service product; if you customize the layout, that credit is yours to keep or hide.',
  },
  {
    title: 'Official products for comparison',
    text: 'Show the Storm Prediction Center outlook and probabilities, Weather Prediction Center rainfall, excessive rainfall and winter outlooks, active NWS warnings, NEXRAD radar or GOES satellite while you draw. They stay read-only, keep their own source and issue time, and you choose whether they appear in the image.',
  },
  {
    title: 'Sized for social media',
    text: 'Portrait 4:5 for Instagram and Facebook, square, 9:16 for stories and 16:9 for X, websites and YouTube posts. The same forecast fits each shape without redrawing.',
  },
  {
    title: 'Your brand on every forecast',
    text: 'Set up a brand kit once with your logo, name, colors and fonts. Add your own text, boxes and images on top, and save a look as your own forecast template for next time.',
  },
  {
    title: 'Projects, next forecasts and GeoJSON',
    text: 'Save the project in your browser and pick it up later. Start the next forecast from the last one: your drawing carries over and the times start empty, so an old issue time is never reused. Export or import your shapes as GeoJSON.',
  },
];


const studioLink = (id) => `/studio?forecast=${id}`;

export default function CustomForecastMapMaker() {
  return (
    <div className="bg-gradient-to-b from-slate-900 to-slate-950">
      <div className="max-w-5xl mx-auto px-5 sm:px-6 py-10 sm:py-14">
        <nav aria-label="Breadcrumb" className="text-xs text-slate-400">
          <Link to="/" className="hover:text-white">Home</Link> <span aria-hidden>/</span>{' '}
          <Link to="/weather-graphics" className="hover:text-white">Weather graphics</Link> <span aria-hidden>/</span> Custom forecast map maker
        </nav>
        <h1 className="mt-4 text-3xl sm:text-5xl font-bold tracking-tight text-white">Custom weather forecast map maker</h1>
        <p className="mt-4 text-lg text-slate-300 leading-relaxed max-w-3xl">
          Draw your own weather forecast on a real map and turn it into a branded graphic for social media: snowfall totals, a severe weather
          outlook, rainfall, ice, temperatures, storm timing or a surface map with fronts. Built for independent forecasters, storm chasers and
          weather creators who would otherwise draw forecast maps by hand in general design software. Free, in your browser.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to={studioLink('fBlank')} className="inline-flex items-center rounded-xl ws-spectrum px-6 py-3 font-semibold text-slate-950">
            Start a forecast map
          </Link>
          <Link to={studioLink('fSnow')} className="inline-flex items-center rounded-xl border border-white/15 px-6 py-3 font-semibold text-slate-100 hover:bg-white/5">
            Make a snowfall map
          </Link>
          <Link to={studioLink('fSevere')} className="inline-flex items-center rounded-xl border border-white/15 px-6 py-3 font-semibold text-slate-100 hover:bg-white/5">
            Draw a severe weather outlook
          </Link>
        </div>

        <section className="mt-12" aria-labelledby="examples">
          <h2 id="examples" className="text-2xl font-semibold text-white">What a custom forecast looks like</h2>
          <p className="mt-2 mb-5 text-sm text-slate-400">Sample drawings made with the tool to show the layout. They are not forecasts, and each image says so.</p>
          <ul className="grid gap-5 sm:grid-cols-3">
            {EXAMPLES.map((e) => (
              <li key={e.src}>
                <figure className="overflow-hidden rounded-2xl border border-white/10 bg-slate-900/60">
                  <img src={e.src} alt={e.alt} width={720} height={900} loading="lazy" decoding="async" className="block h-auto w-full" />
                  <figcaption className="px-4 py-3 text-sm leading-relaxed text-slate-400">{e.caption}</figcaption>
                </figure>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-14" aria-labelledby="how">
          <h2 id="how" className="text-2xl font-semibold text-white">Draw your own weather forecast in five steps</h2>
          <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="rounded-2xl border border-white/10 bg-slate-900/60 p-5">
                <div className="text-sm font-semibold text-sky-300">Step {i + 1}</div>
                <h3 className="mt-1 text-lg font-semibold text-white">{t}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{d}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-14" aria-labelledby="templates">
          <h2 id="templates" className="text-2xl font-semibold text-white">Forecast templates</h2>
          <p className="mt-2 text-sm text-slate-400">Each starts with an empty map and categories you can change. Open one to start drawing.</p>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {FORECAST_TEMPLATES.map((t) => (
              <li key={t.id}>
                <Link to={studioLink(t.id)} className="block h-full rounded-xl border border-white/10 bg-slate-900/60 px-4 py-3 hover:border-sky-400/50 hover:bg-slate-900">
                  <span className="block font-semibold text-white">{t.label}</span>
                  <span className="mt-0.5 block text-sm text-slate-400">{t.blurb}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-14" aria-labelledby="features">
          <h2 id="features" className="text-2xl font-semibold text-white">A weather map drawing tool built for forecasters</h2>
          <dl className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2">
            {FEATURES.map((f) => (
              <div key={f.title}>
                <dt className="font-semibold text-white">{f.title}</dt>
                <dd className="mt-1.5 text-sm leading-relaxed text-slate-400">{f.text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mt-14" aria-labelledby="faq">
          <h2 id="faq" className="text-2xl font-semibold text-white">Questions</h2>
          <div className="mt-5 space-y-5">
            {FAQ.map(([q, a]) => (
              <div key={q}>
                <h3 className="font-semibold text-white">{q}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{a}</p>
              </div>
            ))}
          </div>
          <p className="mt-6 text-sm leading-relaxed text-slate-400">
            For safety decisions, point your followers to official forecasts and warnings at{' '}
            <a href="https://www.weather.gov" className="text-sky-300 hover:text-sky-200" target="_blank" rel="noopener noreferrer">
              weather.gov
            </a>
            .
          </p>
        </section>

        <section className="mt-12 border-t border-white/10 pt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">More from Weather Spectrum</h2>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
            <li><Link to="/weather-graphics" className="text-sky-300 hover:text-sky-200">Weather graphics and radar videos</Link></li>
            <li><Link to="/radar" className="text-sky-300 hover:text-sky-200">Live NEXRAD radar</Link></li>
            <li><Link to="/lightning" className="text-sky-300 hover:text-sky-200">Weather radar with lightning</Link></li>
          </ul>
        </section>
      </div>
    </div>
  );
}

