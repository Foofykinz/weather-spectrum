import React, { useState, useEffect } from 'react';

export default function CookieConsent() {
  const [showBanner, setShowBanner] = useState(false);

  useEffect(() => {
    const consent = localStorage.getItem('cookieConsent');
    
    if (consent === 'accepted') {
      // User previously accepted - load GA
      loadGoogleAnalytics();
    } else if (!consent) {
      // No choice made yet - show banner
      setShowBanner(true);
    }
    // If declined, do nothing (no GA loads)
  }, []);

  const loadGoogleAnalytics = () => {
    // Load GA script dynamically
    const script1 = document.createElement('script');
    script1.async = true;
    script1.src = 'https://www.googletagmanager.com/gtag/js?id=G-9JJV2KQ27V';
    document.head.appendChild(script1);

    // Initialize GA here rather than in an inline <script>, so the Content-Security-Policy needs no
    // 'unsafe-inline' for scripts (docs/csp.md). gtag.js reads the arguments objects, as Google's
    // snippet pushes them; a regular function keeps that.
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer.push(arguments);
    };
    window.gtag('js', new Date());
    window.gtag('config', 'G-9JJV2KQ27V');
  };

  const handleAccept = () => {
    localStorage.setItem('cookieConsent', 'accepted');
    setShowBanner(false);
    loadGoogleAnalytics();
  };

  const handleDecline = () => {
    localStorage.setItem('cookieConsent', 'declined');
    setShowBanner(false);
    // GA never loads - fully compliant!
  };

  if (!showBanner) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 bg-slate-900/95 backdrop-blur text-white p-4 shadow-lg z-[1100] border-t border-white/10">
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex-1 text-sm">
          <p className="font-semibold mb-1">Cookies</p>
          <p className="text-slate-300">
            We use essential cookies for site functionality and analytics cookies to understand how you use our site. 
            By clicking "Accept", you consent to our use of cookies. 
            <a href="/privacy-policy" className="text-sky-400 hover:text-sky-300 ml-1 underline">
              Learn more
            </a>
          </p>
        </div>
        <div className="flex gap-3 flex-shrink-0">
          <button
            onClick={handleDecline}
            className="px-4 py-2 text-sm border border-slate-600 rounded-lg hover:bg-slate-800 transition-colors"
          >
            Decline
          </button>
          <button
            onClick={handleAccept}
            className="px-4 py-2 text-sm bg-sky-400 text-slate-950 rounded-lg hover:bg-sky-300 transition-colors font-semibold"
          >
            Accept All
          </button>
        </div>
      </div>
    </div>
  );
}