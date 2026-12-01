import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';

// Landing page for the post maker (radar posts and tornado warning posts),
// the Studio and its custom forecasts. Everything described here is a feature
// they have today; the carousel's images were made from real data (dates in
// the captions), and the custom forecast image is a sample drawing (it says so).

// The carousel: real graphics made from real data, without edits (dates in the
// captions). Studio graphics are 1080 x 1350; radar posts here are square.
const S = '/examples/studio';
const EXAMPLES = [
  {
    src: `${S}/tornado-warning-on-radar.webp`, w: 720, h: 900, from: 'Studio',
    alt: 'Tornado Warning graphic: super-res reflectivity and velocity from the Kansas City radar side by side, with the warning outline over Sedalia, Missouri.',
    caption: 'Warning on radar: a tornado warning for Cooper and Pettis counties, Missouri, May 6, 2024, over the reflectivity and velocity scans at the moment it was issued.',
  },
  {
    src: '/examples/high-wind-warning-post.jpg', w: 1080, h: 1080, from: 'Radar post',
    alt: 'Radar post: national radar over the Mid-Atlantic with High Wind Warning areas shaded in gold, a header, and a list of active warnings with end times.',
    caption: 'Radar post, Alert style: the High Wind Warnings across the Mid-Atlantic on November 25, 2026, with end times and counties from the NWS alerts.',
  },
  {
    src: `${S}/flood-watches.webp`, w: 720, h: 900, from: 'Studio',
    alt: 'Flood Watches graphic: the watch area shaded green over southern California, Nevada and Arizona, with a callout of when it ends and the big cities it includes.',
    caption: 'Warnings and advisories: the Flood Watches across the Southwest on December 1, 2026, in NWS colors.',
  },
  {
    src: `${S}/tornado-tracks.webp`, w: 720, h: 900, from: 'Studio',
    alt: 'Tornado Tracks graphic: surveyed tornado paths in western Kentucky with the longest path called out.',
    caption: 'Tornado tracks: the tornadoes surveyed in Kentucky on November 29, 2026, from preliminary NWS surveys.',
  },
  {
    src: `${S}/forecast-highs.webp`, w: 720, h: 900, from: 'Studio',
    alt: 'Forecast highs graphic: NWS forecast high temperatures for 24 cities across the US, colored by temperature.',
    caption: 'Highs and lows: NWS forecast highs for Wednesday, December 2, 2026, with the warmest and coldest cities.',
  },
  {
    src: `${S}/flooding-rain-risk.webp`, w: 720, h: 900, from: 'Studio',
    alt: 'Flooding rain risk graphic: the WPC excessive rainfall outlook over southern California with a High Risk area.',
    caption: 'Flooding rain risk: the Weather Prediction Center\'s High Risk for southern California on December 1, 2026.',
  },
  {
    src: `${S}/tornado-threat.webp`, w: 720, h: 900, from: 'Studio',
    alt: "Today's tornado threat graphic: SPC tornado probabilities over the Southwest with the highest chance called out.",
    caption: "Severe threat: the Storm Prediction Center's tornado chances for December 1, 2026.",
  },
  {
    src: '/examples/tornado-warnings-may-2024-post.jpg', w: 1080, h: 1080, from: 'Radar post',
    alt: 'Tornado warning recap: map of every tornado warning polygon issued in May 2024, with a count of 983 warnings and a bar chart by day.',
    caption: 'Tornado warning recap: every tornado warning issued in May 2024, with the total, busiest day, top states and a chart by day.',
  },
  {
    src: `${S}/rain-totals.webp`, w: 720, h: 900, from: 'Studio',
    alt: 'Rain totals graphic: WPC forecast rainfall across the US through Friday, with the wettest spots listed.',
    caption: 'Rain totals: forecast rainfall from December 1 to 4, 2026, from the Weather Prediction Center.',
  },
  {
    src: `${S}/satellite.webp`, w: 720, h: 900, from: 'Studio',
    alt: 'Satellite view graphic: a true-color GOES-East image of the US with major cities labeled.',
    caption: 'Satellite: the GOES-East true-color view of the US on December 1, 2026.',
  },
  {
    src: `${S}/severe-risk.webp`, w: 720, h: 900, from: 'Studio',
    alt: 'Severe risk graphic: the SPC convective outlook with Marginal and Slight risk areas over the Southwest.',
    caption: 'Severe risk: the Storm Prediction Center\'s day 1 outlook for December 1, 2026.',
  },
];

// Swipe on phones, scroll or use the arrows on a computer. Cards snap into place.
function Carousel({ items }) {
  const strip = useRef(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  const update = () => {
    const el = strip.current;
    if (el) setEdge({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 8 });
  };
  useEffect(() => {
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  const go = (dir) => strip.current?.scrollBy({ left: dir * strip.current.clientWidth * 0.8, behavior: 'smooth' });
  const arrow = 'absolute top-[calc(var(--ch)/2)] -translate-y-1/2 z-10 hidden sm:flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-slate-950/80 text-white shadow-lg backdrop-blur hover:bg-slate-800 disabled:opacity-0 transition-opacity';
  return (
    <div className="relative [--ch:min(440px,78vw)]" role="region" aria-roledescription="carousel" aria-label="Example graphics">
      <button type="button" className={`${arrow} -left-3`} onClick={() => go(-1)} disabled={edge.start} aria-label="Previous examples">
        <ChevronLeft className="h-5 w-5" aria-hidden />
      </button>
      <ul
        ref={strip}
        onScroll={update}
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4 [scrollbar-width:thin] [-webkit-overflow-scrolling:touch]"
      >
        {items.map((e) => (
          <li key={e.src} className="snap-start shrink-0" style={{ width: `calc(var(--ch) * ${e.w / e.h})` }}>
            <figure className="overflow-hidden rounded-2xl border border-white/10 bg-slate-900/60">
              <div className="h-[var(--ch)] bg-slate-950">
                <img src={e.src} alt={e.alt} width={e.w} height={e.h} loading="lazy" decoding="async" className="h-full w-full object-cover" />
              </div>
              <figcaption className="px-4 py-3 text-sm leading-relaxed text-slate-400">
                <span className={`mr-2 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${e.from === 'Studio' ? 'bg-sky-400/15 text-sky-300' : 'bg-amber-400/15 text-amber-300'}`}>{e.from}</span>
                {e.caption}
              </figcaption>
            </figure>
          </li>
        ))}
      </ul>
      <button type="button" className={`${arrow} -right-3`} onClick={() => go(1)} disabled={edge.end} aria-label="Next examples">
        <ChevronRight className="h-5 w-5" aria-hidden />
      </button>
    </div>
  );
}


// Two ways in: the post maker on the live radar, and the Studio.
const PATHS = [
  {
    title: 'Open the live radar and make a post',
    blurb: 'For what is happening right now: the radar exactly as you framed it, with the alerts in view.',
    to: '/radar?post=1',
    cta: 'Make a radar post',
    steps: [
      ['Frame the radar', 'Pick a product such as national reflectivity, single-radar reflectivity or velocity, turn on the overlays you want, and move the map to the area you are covering.'],
      ['Press Post', 'The post maker copies the map exactly as it is on screen and fills in a headline, the active alerts in view and a caption from the National Weather Service alerts.'],
      ['Make it yours', 'Pick a size and style, restyle the header, add labels and arrows, and add your logo and colors. Tap anything on the picture to edit it.'],
      ['Save or share', 'Save the image, copy the caption, share straight from your phone, or save every size at once. For video, record the radar loop as a vertical video.'],
    ],
  },
  {
    title: 'Open the Studio and create branded content',
    blurb: 'For graphics and vertical videos built from the data: warnings, outlooks, storm reports, tornado tracks and weather history.',
    to: '/studio',
    cta: 'Open the Studio',
    steps: [
      ['Pick a template', 'Choose a graphic or a vertical video: warnings right now, a warning on radar, severe risk, rain totals, storm reports, tornado tracks, this day in weather history and more.'],
      ['Choose the data', 'Pick the warning, day, month or region. The Studio pulls it from NWS, SPC and WPC and lays it out for you.'],
      ['Add your brand', 'Set up a brand kit once with your logo, colors and fonts, and every graphic and video uses it.'],
      ['Save it', 'Save the image or the MP4 video, sized for social media, or make a YouTube thumbnail to go with it.'],
    ],
  },
  {
    title: 'Draw your own forecast map',
    blurb: 'For your own forecast: snowfall, a severe weather outlook, rainfall, ice, temperatures, storm timing or a surface map with fronts.',
    to: '/studio?forecast=fBlank',
    cta: 'Start a forecast map',
    steps: [
      ['Pick a forecast template', 'Thirteen starting points, from a severe weather outlook to a blank map, each with categories you can change.'],
      ['Draw it', 'Areas, freehand shapes, smooth contours, fronts, arrows and labels, stored as real places so they stay put in every size.'],
      ['Set categories and times', 'What each color means, plus the issue and valid times with the time zone. The legend builds itself.'],
      ['Save it', 'Branded and labeled as your independent forecast, in portrait, square, story or landscape.'],
    ],
  },
];

const FEATURES = [
  {
    title: 'Your own forecast maps',
    text: 'Draw your own weather forecast on a real map: snowfall accumulation, severe weather and tornado, hail or wind chances, rainfall, ice, flash flood risk, temperatures, storm arrival times and surface maps with fronts. Every image is labeled as your independent forecast, with its issue and valid times.',
  },
  {
    title: 'Sizes for every platform',
    text: 'Square (1080 x 1080), wide (1200 x 630) and tall (1080 x 1350) images, plus vertical 1080 x 1920 radar videos for Reels, Shorts and TikTok. "Save all sizes" makes every image size in one go.',
  },
  {
    title: 'Headers with ready-made looks',
    text: 'Standard, warning color, breaking news, minimal, lower third, caution tape and glass looks, or build your own: fonts, colors, a tag with an icon, background, accent stripe, position and size.',
  },
  {
    title: 'Labels, arrows and circles pinned to the map',
    text: 'Labels stay on the town they point at, even if the picture size changes. Style text with fonts, colors, boxes, pills, highlights, outlines, shadows and glow, and pick from curved, double, open and block arrows. Undo and redo included.',
  },
  {
    title: 'Captions from the NWS alerts',
    text: 'The caption is written from the alerts in view: the warning, the areas it covers and when it ends, in the time zone you choose. Edit it or copy it as is.',
  },
  {
    title: 'Your branding',
    text: 'Add your page name, link, logo and colors, and place your logo on the map like any other mark. Every post keeps a small data credit for NOAA/NWS and the map.',
  },
  {
    title: 'Warnings drawn the way you want',
    text: 'Warnings, watches and wind and winter alerts in view are drawn on the picture. Set how solid the fill is, from barely visible to solid, and change their colors.',
  },
  {
    title: 'Templates and autosave',
    text: 'Save a look as a template to reuse on the next post, and your last look is kept in your browser as you go. Only the design is saved (size, style, font, header and colors), never your text, labels or arrows, so old alert details never end up in a new post.',
  },
  {
    title: 'Tornado warning recaps',
    text: 'On the tornado warnings page, turn any year, month or week into a recap graphic: every warning polygon on the map, the total, the busiest day, the top states and a chart by day.',
  },
];

export default function WeatherGraphics() {
  return (
    <div className="bg-gradient-to-b from-slate-900 to-slate-950">
      <div className="max-w-5xl mx-auto px-5 sm:px-6 py-10 sm:py-14">
        <nav aria-label="Breadcrumb" className="text-xs text-slate-400">
          <Link to="/" className="hover:text-white">Home</Link> <span aria-hidden>/</span> Weather graphics
        </nav>
        <h1 className="mt-4 text-3xl sm:text-5xl font-bold tracking-tight text-white">
          Weather graphics and radar videos from real NEXRAD data
        </h1>
        <p className="mt-4 text-lg text-slate-300 leading-relaxed max-w-3xl">
          Open the live radar and make a post from what is on screen, open the Studio and create branded graphics and videos
          from NWS and SPC data, or draw your own forecast map. You get a clear headline, the map, your branding and, for radar
          posts, a caption ready to paste. Free, in your browser, no design software needed.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to="/radar?post=1"
            className="inline-flex items-center rounded-xl ws-spectrum px-6 py-3 font-semibold text-slate-950"
          >
            Make a radar post
          </Link>
          <Link
            to="/studio"
            className="inline-flex items-center rounded-xl ws-spectrum px-6 py-3 font-semibold text-slate-950"
          >
            Open the Studio
          </Link>
          <Link to="/custom-forecast-map-maker" className="inline-flex items-center rounded-xl border border-white/15 px-6 py-3 font-semibold text-slate-100 hover:bg-white/5">
            Draw your own forecast
          </Link>
          <Link to="/tornado-warnings" className="inline-flex items-center rounded-xl border border-white/15 px-6 py-3 font-semibold text-slate-100 hover:bg-white/5">
            Make a tornado warning recap
          </Link>
        </div>

        <section className="mt-12">
          <h2 className="text-2xl font-semibold text-white">Made with Weather Spectrum</h2>
          <p className="mt-2 mb-5 text-sm text-slate-400">Swipe through real graphics from the Studio and the radar post maker, made from official data without edits.</p>
          <Carousel items={EXAMPLES} />
        </section>

        <section className="mt-14 grid items-center gap-6 rounded-2xl border border-white/10 bg-slate-900/60 p-6 sm:grid-cols-[minmax(0,1fr)_16rem]">
          <div>
            <h2 className="text-2xl font-semibold text-white">Draw your own weather forecast</h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              The custom forecast map maker is a weather map drawing tool for your own forecasts: nested snowfall contours, severe weather
              outlooks in your own threat levels, rainfall and ice totals, fronts and pressure centers. Categories, legend, issue and valid
              times and your branding are laid out for you, and the official SPC, WPC and NWS products can sit underneath for comparison.
            </p>
            <Link to="/custom-forecast-map-maker" className="mt-5 inline-flex items-center rounded-xl border border-white/15 px-5 py-2.5 text-sm font-semibold text-slate-100 hover:bg-white/5">
              About the custom forecast map maker
            </Link>
          </div>
          <figure>
            <img src="/examples/studio/custom-snowfall.webp" alt="Sample snowfall forecast map made with the custom forecast map maker, marked as a sample drawing." width={720} height={900} loading="lazy" decoding="async" className="w-full rounded-xl border border-white/10" />
            <figcaption className="mt-2 text-xs text-slate-500">A sample drawing, not a forecast.</figcaption>
          </figure>
        </section>

        <section className="mt-14">
          <h2 className="text-2xl font-semibold text-white">Three ways to make a graphic</h2>
          <div className="mt-6 grid gap-6 lg:grid-cols-3">
            {PATHS.map((p) => (
              <div key={p.to} className="flex flex-col rounded-2xl border border-white/10 bg-slate-900/60 p-6">
                <h3 className="text-xl font-semibold text-white">{p.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{p.blurb}</p>
                <ol className="mt-5 space-y-4">
                  {p.steps.map(([t, d], i) => (
                    <li key={t}>
                      <div className="text-sm font-semibold text-sky-300">Step {i + 1}: <span className="text-white">{t}</span></div>
                      <p className="mt-1 text-sm leading-relaxed text-slate-400">{d}</p>
                    </li>
                  ))}
                </ol>
                <Link to={p.to} className="mt-6 self-start inline-flex items-center rounded-xl border border-white/15 px-5 py-2.5 text-sm font-semibold text-slate-100 hover:bg-white/5">
                  {p.cta}
                </Link>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-14">
          <h2 className="text-2xl font-semibold text-white">What you can make</h2>
          <dl className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2">
            {FEATURES.map((f) => (
              <div key={f.title}>
                <dt className="font-semibold text-white">{f.title}</dt>
                <dd className="mt-1.5 text-sm leading-relaxed text-slate-400">{f.text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mt-14">
          <h2 className="text-2xl font-semibold text-white">Made for people who post about the weather</h2>
          <p className="mt-3 text-slate-300 leading-relaxed max-w-3xl">
            Local weather pages, storm chasers posting from the road, emergency managers, schools and newsrooms all need the same
            thing when weather hits: a clear, accurate graphic, fast. Because every post starts from the real radar scan and the
            official alerts, the times, areas and warning types come from the source instead of being typed by hand.
          </p>
          <p className="mt-3 text-slate-300 leading-relaxed max-w-3xl">
            Graphics show what the radar and the National Weather Service showed at that moment. Always point your followers to
            official warnings at <a href="https://www.weather.gov" className="text-sky-300 hover:text-sky-200" target="_blank" rel="noopener noreferrer">weather.gov</a> for
            safety decisions.
          </p>
        </section>

        <section className="mt-12 border-t border-white/10 pt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">More from Weather Spectrum</h2>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
            <li><Link to="/radar" className="text-sky-300 hover:text-sky-200">Live NEXRAD radar</Link></li>
            <li><Link to="/lightning" className="text-sky-300 hover:text-sky-200">Weather radar with lightning</Link></li>
            <li><Link to="/events" className="text-sky-300 hover:text-sky-200">Tornado radar replays</Link></li>
            <li><Link to="/custom-forecast-map-maker" className="text-sky-300 hover:text-sky-200">Custom forecast map maker</Link></li>
          </ul>
        </section>
      </div>
    </div>
  );
}
