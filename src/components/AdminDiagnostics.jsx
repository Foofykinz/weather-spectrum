import React, { useCallback, useEffect, useState } from 'react';
import { Activity, RefreshCw, Copy, Trash2 } from 'lucide-react';
import { ops, BUILD, TRANSMISSION } from '../ops/diagnostics';
import { configuredGateway, DEFAULT_GATEWAY } from '../utils/dataGateway';
import { fetchBuffered } from '../utils/fetchTimeout';

// The operations center's admin view (docs/operations-center.md): the build running, this
// browser's recorded errors and data sources, the data gateway's own health, and whether anything
// is sent (it isn't). Shown only on the admin page after the server has accepted the sign-in.
// What's here is this browser's own record: other visitors' errors stay on their devices while
// sending is off.

const ago = (iso, now) => {
  if (!iso) return '—';
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 90) return `${s} s ago`;
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  if (s < 172800) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
};
const Section = ({ title, children }) => (
  <section className="mt-6">
    <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500 mb-2">{title}</h3>
    {children}
  </section>
);

export default function AdminDiagnostics() {
  const [snap, setSnap] = useState(() => ops.snapshot());
  const [now, setNow] = useState(() => Date.now());
  const [gw, setGw] = useState({ state: 'loading' });
  const [note, setNote] = useState('');
  const gateway = configuredGateway() || DEFAULT_GATEWAY;

  const refresh = useCallback(async () => {
    setSnap(ops.snapshot());
    setNow(Date.now());
    setGw({ state: 'loading' });
    try {
      const r = await fetchBuffered(`${gateway}/v1/health`, { timeout: 10000, cache: 'no-store' });
      if (!r.ok) throw new Error(`answered ${r.status}`);
      setGw({ state: 'ok', health: await r.json() });
    } catch (err) {
      setGw({ state: 'failed', error: err.message });
    }
  }, [gateway]);
  useEffect(() => {
    refresh();
  }, [refresh]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(ops.buildReport(), null, 2));
      setNote('Copied: the same data shown here, nothing more.');
    } catch {
      setNote("Couldn't copy (the browser refused).");
    }
  };
  const clear = () => {
    ops.clear();
    setSnap(ops.snapshot());
    setNote("This browser's record is cleared.");
  };

  const sources = Object.values(snap.sources).sort((a, b) => (b.failed > 0) - (a.failed > 0) || a.host.localeCompare(b.host));
  const errors = [...snap.errors].reverse();

  return (
    <div className="max-w-4xl mx-auto px-6 mt-10" aria-label="Diagnostics">
      <div className="bg-white rounded-3xl shadow-xl border border-gray-200 p-8">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Activity className="w-6 h-6 text-orange-600" /> Diagnostics
          </h2>
          <div className="flex gap-2">
            <button type="button" onClick={refresh} className="px-3 py-2 rounded-xl border border-gray-300 text-sm flex items-center gap-1 hover:bg-gray-50">
              <RefreshCw className="w-4 h-4" /> Refresh
            </button>
            <button type="button" onClick={copy} className="px-3 py-2 rounded-xl border border-gray-300 text-sm flex items-center gap-1 hover:bg-gray-50">
              <Copy className="w-4 h-4" /> Copy report
            </button>
            <button type="button" onClick={clear} className="px-3 py-2 rounded-xl border border-gray-300 text-sm flex items-center gap-1 hover:bg-gray-50">
              <Trash2 className="w-4 h-4" /> Clear
            </button>
          </div>
        </div>
        {note && <p className="mt-3 text-sm text-gray-600" role="status">{note}</p>}

        <dl className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div className="rounded-xl bg-gray-50 p-4">
            <dt className="text-gray-500">Build</dt>
            <dd className="font-mono text-gray-900" data-build>{BUILD.id}</dd>
            <dd className="text-xs text-gray-500">{BUILD.time ? `built ${new Date(BUILD.time).toLocaleString()}` : ''}</dd>
          </div>
          <div className="rounded-xl bg-gray-50 p-4">
            <dt className="text-gray-500">Sending diagnostics</dt>
            <dd className="font-semibold text-gray-900" data-transmission>{TRANSMISSION.enabled ? 'On' : 'Off'}</dd>
            <dd className="text-xs text-gray-500">Nothing leaves this browser. Each visitor's record stays on their own device.</dd>
          </div>
          <div className="rounded-xl bg-gray-50 p-4">
            <dt className="text-gray-500">This browser</dt>
            <dd className="text-gray-900">{snap.errors.reduce((n, e) => n + e.count, 0)} errors · {sources.length} sources</dd>
          </div>
        </dl>

        <Section title="Data gateway (its own health, live)">
          {gw.state === 'loading' && <p className="text-sm text-gray-500">Asking the gateway…</p>}
          {gw.state === 'failed' && <p className="text-sm text-red-700">The gateway's health couldn't be read ({gw.error}). The site falls back to the sources directly.</p>}
          {gw.state === 'ok' && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-gateway-health>
                <thead className="text-left text-gray-500">
                  <tr><th className="py-1 pr-3">Source</th><th className="pr-3">Last success</th><th className="pr-3">Last failure</th><th className="pr-3">Failures in a row</th><th>Served (stale)</th></tr>
                </thead>
                <tbody>
                  {Object.entries(gw.health.adapters || {}).map(([name, a]) => (
                    <tr key={name} className="border-t border-gray-100">
                      <td className="py-1 pr-3 font-mono">{name}</td>
                      <td className="pr-3">{ago(a.lastSuccess, now)}</td>
                      <td className="pr-3">{a.lastFailure ? `${ago(a.lastFailure, now)}: ${a.lastError || ''}` : '—'}</td>
                      <td className={`pr-3 ${a.failures ? 'text-red-700 font-semibold' : ''}`}>{a.failures}</td>
                      <td>{a.served} ({a.stale})</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-1 text-xs text-gray-500">From one gateway instance (build {gw.health.build}); others keep their own counts.</p>
            </div>
          )}
        </Section>

        <Section title="Data sources, as this browser saw them">
          {!sources.length ? (
            <p className="text-sm text-gray-500">No requests recorded yet in this browser.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-sources>
                <thead className="text-left text-gray-500">
                  <tr><th className="py-1 pr-3">Host</th><th className="pr-3">OK / failed</th><th className="pr-3">Last success</th><th className="pr-3">Last failure</th><th className="pr-3">Time</th><th>Newest data</th></tr>
                </thead>
                <tbody>
                  {sources.map((s) => (
                    <tr key={s.host} className="border-t border-gray-100">
                      <td className="py-1 pr-3 font-mono">{s.host}</td>
                      <td className={`pr-3 ${s.failed ? 'text-red-700' : ''}`}>{s.ok} / {s.failed}</td>
                      <td className="pr-3">{ago(s.lastOk, now)}</td>
                      <td className="pr-3">{s.lastFail ? `${ago(s.lastFail, now)}: ${s.lastError}` : '—'}</td>
                      <td className="pr-3">{s.ms != null ? `${s.ms} ms` : '—'}</td>
                      <td>{s.dataTime ? ago(s.dataTime, now) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-1 text-xs text-gray-500">"Newest data" is the time the source's own data carries, where it states one (through the data gateway).</p>
            </div>
          )}
        </Section>

        <Section title="Errors in this browser (newest first)">
          {!errors.length ? (
            <p className="text-sm text-gray-500">None recorded.</p>
          ) : (
            <ul className="space-y-2" data-errors>
              {errors.map((e, i) => (
                <li key={i} className="rounded-xl border border-gray-200 p-3 text-sm">
                  <div className="flex justify-between gap-3">
                    <span className="font-semibold text-gray-900 break-words">{e.message}</span>
                    <span className="text-gray-500 whitespace-nowrap">{e.count > 1 ? `${e.count}× · ` : ''}{ago(e.last, now)}</span>
                  </div>
                  <div className="text-xs text-gray-500">{e.kind} · {e.path} · build {e.build}</div>
                  {e.stack && <pre className="mt-1 text-xs text-gray-600 whitespace-pre-wrap break-words">{e.stack}</pre>}
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}
