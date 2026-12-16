// Saved routes: overview map of all saved trips + filterable, searchable cards.
// "Show on map" opens the planner with the same A and B and re-runs the search
// (routes are recomputed with today's hazards, weather and air quality).
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon } from "../components/Layout.jsx";
import SavedMap from "../components/SavedMap.jsx";
import { Alert } from "../components/ui.jsx";
import { api } from "../lib/api.js";
import { ROUTE_KINDS, km, mins } from "../lib/trip.js";

const DRIVE_KMH = 22; // same estimate as the backend
const kindOf = (s) => (s === "healthiest" ? "safest" : ROUTE_KINDS[s] ? s : "shortest");

function timeAgo(unixSeconds) {
  const s = Math.max(0, Date.now() / 1000 - unixSeconds);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(unixSeconds * 1000).toLocaleDateString();
}

// Saved names look like "Liberty Market → Badshahi Mosque"; use them as pin labels if possible.
function endLabels(route) {
  const parts = route.name.split("→").map((p) => p.trim());
  return parts.length === 2 && parts[0] && parts[1] ? parts : ["Saved start", "Saved destination"];
}

function RouteCard({ route, active, onHover, onShow, onDelete, cardRef }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const kind = kindOf(route.strategy);
  const meta = ROUTE_KINDS[kind];
  const [from, to] = endLabels(route);

  return (
    <li
      ref={cardRef}
      onMouseEnter={() => onHover(route.id)}
      onMouseLeave={() => onHover(null)}
      onFocus={() => onHover(route.id)}
      className={`group relative overflow-hidden rounded-2xl border bg-ink-900/70 p-5 backdrop-blur transition duration-300 [transform-style:preserve-3d] hover:-translate-y-1 ${
        active ? "border-white/20 shadow-[0_18px_50px_-18px_rgba(124,108,255,0.8)]" : "border-line hover:border-white/15"
      }`}
    >
      {/* soft colour wash in the route's colour */}
      <span className="pointer-events-none absolute -right-16 -top-16 size-40 rounded-full opacity-20 blur-3xl transition-opacity group-hover:opacity-40" style={{ background: meta.color }} />
      <div className="relative flex items-start justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white/[0.04] px-2 py-0.5 text-[11px] text-zinc-300">
          <span className="size-1.5 rounded-full" style={{ background: meta.color }} />
          {meta.label}
        </span>
        <span className="text-[11px] text-zinc-500">{timeAgo(route.created_at)}</span>
      </div>

      <h3 className="relative mt-3 line-clamp-2 text-base font-semibold text-white">{route.name}</h3>

      {/* A → B timeline */}
      <div className="relative mt-3 space-y-1.5 text-xs text-zinc-400">
        <p className="flex items-center gap-2">
          <span className="grid size-4 place-items-center rounded-full bg-accent text-[9px] font-bold text-white">A</span>
          <span className="truncate">{from}</span>
        </p>
        <p className="flex items-center gap-2">
          <span className="grid size-4 place-items-center rounded-full bg-white text-[9px] font-bold text-ink-950">B</span>
          <span className="truncate">{to}</span>
        </p>
      </div>

      <div className="relative mt-4 flex items-end gap-5">
        <div>
          <p className="text-xl font-semibold text-white">{km(route.distance_m)}</p>
          <p className="text-[11px] text-zinc-500">distance</p>
        </div>
        <div>
          <p className="text-xl font-semibold text-white">{mins((route.distance_m / 1000 / DRIVE_KMH) * 60)}</p>
          <p className="text-[11px] text-zinc-500">by car (est.)</p>
        </div>
        <span className="ml-auto rounded-md bg-white/5 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-zinc-400">{route.mode}</span>
      </div>

      <div className="relative mt-5 flex gap-2">
        <button
          type="button"
          onClick={() => onShow(route)}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white shadow-[0_8px_24px_-10px_rgba(124,108,255,0.9)] transition hover:bg-[#8b7dff]"
        >
          <Icon name="route" className="size-4" /> Show on map
        </button>
        {confirming ? (
          <span className="flex gap-1">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                const ok = await onDelete(route.id);
                if (!ok) {
                  setBusy(false);
                  setConfirming(false);
                }
              }}
              className="rounded-lg bg-red-500/90 px-3 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-60"
            >
              {busy ? "…" : "Delete"}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="rounded-lg border border-line px-3 py-2 text-sm text-zinc-300 hover:bg-white/5">
              Keep
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="rounded-lg border border-line px-3 py-2 text-sm text-zinc-400 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-200"
            aria-label={`Delete ${route.name}`}
          >
            Delete
          </button>
        )}
      </div>
    </li>
  );
}

export default function SavedRoutes() {
  const navigate = useNavigate();
  const [routes, setRoutes] = useState(null); // null = still loading
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("newest");
  const [hover, setHover] = useState(null);
  const cardRefs = useRef({});

  useEffect(() => {
    api("/routes")
      .then(setRoutes)
      .catch((e) => {
        setError(e.message);
        setRoutes([]);
      });
  }, []);

  const counts = useMemo(() => {
    const c = { all: routes?.length ?? 0, shortest: 0, safest: 0, recommended: 0 };
    for (const r of routes ?? []) c[kindOf(r.strategy)] += 1;
    return c;
  }, [routes]);

  // filter + search + sort: O(n log n) for n saved routes (max 20 from the API)
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (routes ?? []).filter((r) => (filter === "all" || kindOf(r.strategy) === filter) && (!q || r.name.toLowerCase().includes(q)));
    const by = {
      newest: (a, b) => b.created_at - a.created_at,
      oldest: (a, b) => a.created_at - b.created_at,
      shortest: (a, b) => a.distance_m - b.distance_m,
      longest: (a, b) => b.distance_m - a.distance_m,
    }[sort];
    return [...list].sort(by);
  }, [routes, filter, query, sort]);

  const show = (r) => {
    const [from, to] = endLabels(r);
    navigate("/planner", {
      state: { trip: { start: { lat: r.start_lat, lon: r.start_lon, label: from }, dest: { lat: r.dest_lat, lon: r.dest_lon, label: to }, strategy: r.strategy } },
    });
  };

  const remove = async (id) => {
    try {
      await api(`/routes/${id}`, { method: "DELETE" });
      setRoutes((cur) => cur.filter((r) => r.id !== id));
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  };

  const selectFromMap = (id) => {
    setHover(id);
    cardRefs.current[id]?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const totalKm = (routes ?? []).reduce((s, r) => s + r.distance_m, 0);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.25em] text-accent-soft">Saved routes</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white md:text-4xl">Your trips</h1>
          {routes && routes.length > 0 && (
            <p className="mt-2 text-sm text-zinc-400">
              {routes.length} saved · {km(totalKm)} in total. Opening a trip recalculates it with today's hazards, weather and air quality.
            </p>
          )}
        </div>
        <Link to="/planner" className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium text-ink-950 hover:bg-zinc-200">
          <Icon name="route" className="size-4" /> Plan a new trip
        </Link>
      </div>

      <div className="mt-6">
        <Alert>{error}</Alert>
      </div>

      {routes === null && (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-60 animate-pulse rounded-2xl border border-line bg-white/[0.03]" />
          ))}
        </div>
      )}

      {routes && routes.length === 0 && !error && (
        <div className="bg-dots relative mt-8 overflow-hidden rounded-3xl border border-line px-6 py-16 text-center">
          <div className="pointer-events-none absolute left-1/2 top-1/2 size-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/15 blur-[100px]" />
          <span className="relative mx-auto grid size-14 place-items-center rounded-2xl bg-accent/15 text-accent-soft ring-1 ring-accent/30">
            <Icon name="bookmark" className="size-7" />
          </span>
          <h2 className="relative mt-5 text-lg font-semibold text-white">No saved routes yet</h2>
          <p className="relative mx-auto mt-2 max-w-sm text-sm text-zinc-400">Plan a trip, pick the route you like, and press Save. It will show up here.</p>
          <Link to="/planner" className="relative mt-6 inline-flex rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white hover:bg-[#8b7dff]">
            Plan a trip
          </Link>
        </div>
      )}

      {routes && routes.length > 0 && (
        <>
          <div className="relative mt-8 h-[300px] overflow-hidden rounded-3xl border border-line shadow-2xl shadow-black/50 md:h-[360px]">
            <SavedMap routes={shown} highlight={hover} onSelect={selectFromMap} />
            <div className="pointer-events-none absolute left-3 top-3 mr-16 flex flex-wrap gap-x-2 gap-y-1 rounded-2xl border border-line bg-ink-950/80 px-3 py-1 text-[11px] text-zinc-300 backdrop-blur">
              {Object.entries(ROUTE_KINDS).map(([k, v]) => (
                <span key={k} className="inline-flex items-center gap-1">
                  <span className="h-0.5 w-3 rounded" style={{ background: v.color }} /> {v.label}
                </span>
              ))}
            </div>
          </div>

          {/* toolbar */}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <div className="flex max-w-full overflow-x-auto whitespace-nowrap rounded-full border border-line bg-white/[0.03] p-1 [scrollbar-width:none]" role="tablist" aria-label="Filter by route type">
              {[["all", "All"], ...Object.entries(ROUTE_KINDS).map(([k, v]) => [k, v.label])].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={filter === k}
                  onClick={() => setFilter(k)}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs transition ${filter === k ? "bg-white text-ink-950" : "text-zinc-400 hover:text-white"}`}
                >
                  {label} <span className={filter === k ? "text-zinc-500" : "text-zinc-600"}>{counts[k]}</span>
                </button>
              ))}
            </div>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name…"
              aria-label="Search saved routes"
              className="min-w-0 flex-1 rounded-full border border-line bg-white/[0.03] px-4 py-1.5 text-sm text-white placeholder:text-zinc-600 outline-none focus:border-accent/60 sm:max-w-xs"
            />
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="Sort saved routes"
              className="rounded-full border border-line bg-ink-900 px-3 py-1.5 text-sm text-zinc-300 outline-none focus:border-accent/60"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="shortest">Shortest first</option>
              <option value="longest">Longest first</option>
            </select>
          </div>

          {shown.length === 0 ? (
            <p className="mt-8 text-sm text-zinc-500">No saved routes match. Try another filter or search.</p>
          ) : (
            <ul className="mt-6 grid gap-4 [perspective:1200px] sm:grid-cols-2 xl:grid-cols-3">
              {shown.map((r) => (
                <RouteCard
                  key={r.id}
                  route={r}
                  active={hover === r.id}
                  onHover={setHover}
                  onShow={show}
                  onDelete={remove}
                  cardRef={(el) => {
                    cardRefs.current[r.id] = el;
                  }}
                />
              ))}
            </ul>
          )}
          <p className="mt-6 text-[11px] text-zinc-500">The map shows each trip as a straight link from A to B. Open a trip to see the real road route. Up to 20 most recent trips are listed.</p>
        </>
      )}
    </div>
  );
}
