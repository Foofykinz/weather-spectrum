import React, { Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Link, useLocation } from 'react-router-dom';
import { lazyPage } from './utils/lazyPage';
import PageErrorBoundary from './components/PageErrorBoundary';

import Home from './pages/home';
import About from './pages/About';
import CityRadar from './pages/CityRadar';
import StationPage from './pages/StationPage';
import NotFound from './pages/NotFound';
import EventPage from './pages/EventPage';
import EventsIndex from './pages/EventsIndex';
import TornadoWarnings from './pages/TornadoWarnings';
import StormLabPro from './pages/StormLabPro';
import LightningPage from './pages/LightningPage';
import WeatherGraphics from './pages/WeatherGraphics';
import CustomForecastMapMaker from './pages/CustomForecastMapMaker';
import TornadoSeason from './pages/TornadoSeason';
import CookieConsent from './components/CookieConsent';
import { initOneSignal } from './utils/oneSignalConfig';
import { useSeo } from './seo/useSeo';
import { CITIES } from './seo/places';
import { cityPath } from './seo/meta';

// The radar application and admin page load on demand, so content pages
// (home, about, city and station pages) stay light.
const RadarPage = lazyPage(() => import('./pages/RadarPage'));
const Admin = lazyPage(() => import('./pages/Admin'));
const BroadcastPage = lazyPage(() => import('./pages/BroadcastPage'));
const Studio = lazyPage(() => import('./pages/Studio')); // private: not linked, noindex
const Onion = lazyPage(() => import('./pages/Onion')); // private (Alex's studio, behind a code): not linked, noindex
// The 24/7 stream page: no cookie banner or notification prompt on screen.
const isBroadcast = () => typeof window !== 'undefined' && window.location.pathname.startsWith('/broadcast');

const loading = <div className="fixed inset-0 z-[55] bg-[#0b0f17]" aria-label="Loading radar" />;

function Header() {
  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-gradient-to-r from-slate-900 to-blue-950/95 backdrop-blur">
      <div className="max-w-7xl mx-auto px-5 sm:px-6 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <img src="/logo-96.png" alt="" width="40" height="40" className="w-10 h-10 shrink-0" />
          <span className="text-base sm:text-lg font-bold tracking-tight text-white">Weather Spectrum</span>
        </Link>
        <nav className="flex items-center gap-4 sm:gap-7 text-sm font-semibold whitespace-nowrap">
          <Link to="/radar" className="flex items-center gap-2 text-gray-300 hover:text-white transition-colors">
            <span className="w-2 h-2 rounded-full bg-red-500" aria-hidden />
            Live Radar
          </Link>
          <Link to="/about" className="text-gray-300 hover:text-white transition-colors">
            About
          </Link>
        </nav>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="border-t border-white/10 bg-slate-950">
      <div className="max-w-7xl mx-auto px-5 sm:px-6 py-10 text-sm">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="font-semibold text-white">Weather Spectrum</p>
            <p className="mt-1 text-slate-400 max-w-md">
              Independent radar viewer. Not affiliated with NOAA, the National Weather Service or the other data providers listed.
            </p>
          </div>
          <div className="flex flex-col gap-3">
            <nav aria-label="Site" className="flex flex-wrap gap-x-6 gap-y-2 text-slate-300">
              <Link to="/radar" className="hover:text-white transition-colors">Live Radar</Link>
              <Link to="/lightning" className="hover:text-white transition-colors">Radar with lightning</Link>
              <Link to="/weather-graphics" className="hover:text-white transition-colors">Weather graphics</Link>
              <Link to="/events" className="hover:text-white transition-colors">Tornado radar replays</Link>
              <Link to="/tornado-warnings" className="hover:text-white transition-colors">Tornado warnings by year</Link>
              <Link to="/tornado-season" className="hover:text-white transition-colors">Tornado season by month</Link>
              <a href="https://hailspectrum.com/map" className="hover:text-white transition-colors">Hail map (Hail Spectrum)</a>
              <Link to="/about" className="hover:text-white transition-colors">About</Link>
              {/* Legal pages are standalone documents served directly by the host. */}
              <a href="/privacy-policy" className="hover:text-white transition-colors">Privacy Policy</a>
              <a href="/terms-of-service" className="hover:text-white transition-colors">Terms of Service</a>
            </nav>
            <nav aria-label="Radar by city" className="flex flex-wrap gap-x-6 gap-y-2 text-slate-400">
              {CITIES.map((c) => (
                <Link key={c.slug} to={cityPath(c)} className="hover:text-white transition-colors">{c.name} radar</Link>
              ))}
            </nav>
            <nav aria-label="Sister sites" className="flex flex-wrap items-center gap-x-6 gap-y-2 text-slate-400">
              <span className="text-slate-500">Sister sites:</span>
              <a href="https://tornadospectrum.com" target="_blank" rel="noopener" className="hover:text-white transition-colors">Tornado Spectrum</a>
              <a href="https://floodspectrum.com" target="_blank" rel="noopener" className="hover:text-white transition-colors">Flood Spectrum</a>
              <a href="https://firespectrum.com" target="_blank" rel="noopener" className="hover:text-white transition-colors">Fire Spectrum</a>
            </nav>
          </div>
        </div>
        <p className="mt-8 text-xs leading-relaxed text-slate-500">
          Radar and lightning data: NOAA / National Weather Service, NOAA NEXRAD Level III (NODD, Unidata), NOAA GOES-19/18 GLM,
          Iowa Environmental Mesonet. Basemap: OpenFreeMap, OpenMapTiles, OpenStreetMap contributors.
        </p>
        <p className="mt-2 text-xs text-slate-500">© {new Date().getFullYear()} Weather Spectrum</p>
      </div>
    </footer>
  );
}

// Everything inside the router. Shared by the browser (BrowserRouter) and the
// prerender step (StaticRouter, see entry-server.jsx).
export function AppShell() {
  useSeo();
  const { pathname } = useLocation();
  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100">
      <Header />
      <main className="flex-1">
        <PageErrorBoundary resetKey={pathname}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/radar" element={<Suspense fallback={loading}><RadarPage /></Suspense>} />
          <Route path="/radar/:slug" element={<CityRadar />} />
          <Route path="/stations/:icao" element={<StationPage />} />
          <Route path="/about" element={<About />} />
          <Route path="/events" element={<EventsIndex />} />
          <Route path="/events/:slug" element={<EventPage />} />
          <Route path="/tornado-warnings" element={<TornadoWarnings />} />
          <Route path="/tornado-season" element={<TornadoSeason />} />
          <Route path="/storm-lab-pro" element={<StormLabPro />} />
          <Route path="/lightning" element={<LightningPage />} />
          <Route path="/weather-graphics" element={<WeatherGraphics />} />
          <Route path="/custom-forecast-map-maker" element={<CustomForecastMapMaker />} />
          <Route path="/admin" element={<Suspense fallback={null}><Admin /></Suspense>} />
          <Route path="/broadcast" element={<Suspense fallback={loading}><BroadcastPage /></Suspense>} />
          <Route path="/studio" element={<Suspense fallback={null}><Studio /></Suspense>} />
          <Route path="/onion" element={<Suspense fallback={null}><Onion /></Suspense>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </PageErrorBoundary>
      </main>
      {/* Studio on a phone is a full-screen workspace: no site footer to scroll into. */}
      <div className={pathname === '/studio' || pathname === '/onion' ? 'hidden lg:block' : undefined}>
        <Footer />
      </div>
      {!isBroadcast() && <CookieConsent />}
    </div>
  );
}

export default function App() {
  useEffect(() => {
    if (!isBroadcast()) initOneSignal();
  }, []);
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}
