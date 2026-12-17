// Trip planner: pick A and B in Lahore, choose liked place kinds, get 3 routes on a tilted 3D map.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import PlannerMap from "../components/PlannerMap.jsx";
import TripAssistant from "../components/TripAssistant.jsx";
import { ArrowUpDown, LocateFixed, X } from "lucide-react";
import { Alert, CategoryIcon } from "../components/ui.jsx";
import { api } from "../lib/api.js";
import { FALLBACK_CATEGORIES, LAHORE_CENTER, LANDMARKS, ROUTE_KINDS, aqiTone, inLahore, km, mins } from "../lib/trip.js";

const fmtPoint = (lat, lon) => `${lat.toFixed(4)}, ${lon.toFixed(4)}`;

// Search box with suggestions from /api/geocode (Geoapify, limited to Lahore).
function PlaceInput({ letter, color, label, value, active, onActivate, onChoose, onClear }) {
  const [text, setText] = useState("");
  const [hits, setHits] = useState([]);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const q = text.trim();
    if (q.length < 2) return undefined;
    const t = setTimeout(() => {
      api(`/geocode?text=${encodeURIComponent(q)}`)
        .then((r) => {
          setHits(r);
          setError(r.length ? "" : "No matches in Lahore.");
        })
        .catch((e) => {
          setHits([]);
          setError(e.message);
        });
    }, 350); // wait until the user stops typing
    return () => clearTimeout(t);
  }, [text]);

  return (
    <div className="relative">
      <div
        className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 transition ${active ? "border-accent/70 bg-accent/10 ring-4 ring-accent/10" : "border-line bg-white/[0.03]"}`}
      >
        <span className="grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-bold" style={{ background: color, color: letter === "A" ? "#fff" : "#0c0c11" }}>
          {letter}
        </span>
        <input
          aria-label={label}
          className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-zinc-500 outline-none"
          placeholder={value ? value.label : `${label}: search or click the map`}
          value={text}
          onFocus={() => {
            onActivate();
            setOpen(true);
          }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            if (e.target.value.trim().length < 2) {
              setHits([]);
              setError("");
            }
          }}
        />
        {value && (
          <button type="button" onClick={onClear} className="text-xs text-zinc-500 hover:text-white" aria-label={`Clear ${label}`}>
            <X className="size-3.5" />
          </button>
        )}
      </div>
      {value && !text && <p className="mt-1 truncate pl-10 text-xs text-zinc-400">{value.label}</p>}
      {open && text.trim().length >= 2 && (hits.length > 0 || error) && (
        <ul className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-line bg-ink-850 shadow-2xl">
          {error && <li className="px-3 py-2 text-xs text-zinc-400">{error}</li>}
          {hits.map((h) => (
            <li key={`${h.lat},${h.lon},${h.name}`}>
              <button
                type="button"
                className="block w-full px-3 py-2 text-left hover:bg-white/5"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChoose({ lat: h.lat, lon: h.lon, label: h.name });
                  setText("");
                  setHits([]);
                  setOpen(false);
                }}
              >
                <span className="block text-sm text-white">{h.name}</span>
                <span className="block truncate text-xs text-zinc-500">{h.address}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RouteCard({ kind, route, shortest, selected, onSelect }) {
  const meta = ROUTE_KINDS[kind];
  const diff = shortest?.exposure_score ? Math.round((1 - route.exposure_score / shortest.exposure_score) * 100) : 0;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`group relative w-full overflow-hidden rounded-2xl border p-4 text-left transition duration-300 ${
        selected ? "border-white/20 bg-white/[0.07] shadow-[0_10px_40px_-12px_rgb(var(--glow)/0.6)]" : "border-line bg-white/[0.02] hover:-translate-y-0.5 hover:bg-white/[0.05]"
      }`}
    >
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: meta.color, opacity: selected ? 1 : 0.4 }} />
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-white">{meta.label}</h3>
        <p className="text-sm text-white">
          <span className="font-semibold">{mins(route.duration_min)}</span> <span className="text-zinc-400">· {km(route.distance_m)}</span>
        </p>
      </div>
      <p className="mt-1 text-xs text-zinc-400">{meta.text}</p>
      <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
        {kind !== "shortest" && diff !== 0 && (
          <span className={`rounded-full px-2 py-0.5 ${diff > 0 ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300"}`}>
            {diff > 0 ? `${diff}% less exposure` : `${-diff}% more exposure`}
          </span>
        )}
        <span className={`rounded-full px-2 py-0.5 ${route.hazards_near ? "bg-amber-500/15 text-amber-300" : "bg-white/5 text-zinc-400"}`}>
          {route.hazards_near ? `${route.hazards_near} hazard${route.hazards_near > 1 ? "s" : ""} nearby` : "No reported hazards"}
        </span>
        {route.places?.length > 0 && <span className="rounded-full bg-accent/15 px-2 py-0.5 text-accent-soft">{route.places.length} places on the way</span>}
      </div>
    </button>
  );
}

// "Fan hover": one stack of cards per place type along the route. Hover, focus or tap a stack
// and it fans open (the others fade back); click a card to fly the map to that place.
const FAN_MAX = 4;
function PlacesFan({ places, labelOf, onFocus }) {
  const [openKind, setOpenKind] = useState(null);
  const groups = useMemo(() => {
    const by = new Map();
    for (const p of places) by.set(p.kind, [...(by.get(p.kind) ?? []), p]);
    return [...by.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [places]);
  return (
    <div className="fan-row">
      {groups.map(([kind, list]) => {
        const shown = list.slice(0, FAN_MAX);
        const mid = (shown.length - 1) / 2;
        return (
          <div key={kind} className={`fan-stack ${openKind === kind ? "is-open" : ""}`} onClick={() => setOpenKind((k) => (k === kind ? null : kind))}>
            <div className="fan-deck">
              {shown.map((p, j) => (
                <button
                  key={p.id || `${p.lat},${p.lon}`}
                  type="button"
                  className="fan-card"
                  style={{ "--d": j, "--o": j - mid, zIndex: FAN_MAX - j }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenKind(kind);
                    onFocus(p);
                  }}
                  title={p.address ? `${p.name}, ${p.address}` : p.name}
                >
                  <span className="grid size-6 place-items-center rounded-lg bg-accent/15 text-accent-soft">
                    <CategoryIcon kind={kind} className="size-3.5" />
                  </span>
                  <span className="line-clamp-2 text-[11px] font-medium leading-tight text-white">{p.name}</span>
                  <span className="mt-auto truncate text-[9px] text-zinc-500">{p.address}</span>
                </button>
              ))}
            </div>
            <p className="mt-2.5 text-xl font-semibold leading-none text-white">{list.length}</p>
            <p className="mt-1 truncate text-[11px] text-zinc-400">{labelOf(kind)}</p>
          </div>
        );
      })}
    </div>
  );
}

export default function Planner() {
  // A saved route opened from /saved arrives as router state: { trip: { start, dest, strategy } }
  const location = useLocation();
  const navigate = useNavigate();
  const [pendingTrip, setPendingTrip] = useState(() => location.state?.trip ?? null);
  const [start, setStart] = useState(() => location.state?.trip?.start ?? null);
  const [dest, setDest] = useState(() => location.state?.trip?.dest ?? null);
  const [active, setActive] = useState(() => (location.state?.trip ? "dest" : "start"));
  const [prefsReady, setPrefsReady] = useState(false);
  const [categories, setCategories] = useState(FALLBACK_CATEGORIES);
  const [chosen, setChosen] = useState([]);
  const [prefsMsg, setPrefsMsg] = useState("");
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState("recommended");
  const [loading, setLoading] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [hazards, setHazards] = useState([]);
  const [conditions, setConditions] = useState(null);
  const [focus, setFocus] = useState(null);
  const [saveName, setSaveName] = useState("");
  const [saveMsg, setSaveMsg] = useState("");
  const lastSearch = useRef(null);
  const [assistantOpen, setAssistantOpen] = useState(false);

  useEffect(() => {
    api("/place-categories").then(setCategories).catch(() => {});
    api("/preferences")
      .then((r) => setChosen(r.categories))
      .catch(() => setChosen(["cafe", "park", "food"]))
      .finally(() => setPrefsReady(true));
    api(`/hazards?lat=${LAHORE_CENTER.lat}&lon=${LAHORE_CENTER.lon}&radius_km=20`).then(setHazards).catch(() => {});
    api(`/conditions?lat=${LAHORE_CENTER.lat}&lon=${LAHORE_CENTER.lon}`)
      .then((c) => setConditions({ us_aqi: c.air.us_aqi, category: c.air.category, temperature_c: c.weather.temperature_c, description: c.weather.description }))
      .catch(() => {});
  }, []);

  // live seconds counter while routes are computed
  useEffect(() => {
    if (!loading) return undefined;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [loading]);

  const setPoint = useCallback((which, point) => {
    if (point && !inLahore(point.lat, point.lon)) {
      setNotice("Only Lahore is available for now. Please pick a point inside Lahore.");
      return;
    }
    setNotice("");
    setResult(null);
    if (which === "start") {
      setStart(point);
      if (point) setActive("dest");
    } else {
      setDest(point);
    }
  }, []);

  const onPick = useCallback(
    (lat, lon) => setPoint(active, { lat, lon, label: `Pinned point (${fmtPoint(lat, lon)})` }),
    [active, setPoint],
  );
  const onDragPin = useCallback((which, lat, lon) => setPoint(which, { lat, lon, label: `Pinned point (${fmtPoint(lat, lon)})` }), [setPoint]);

  const myLocation = () => {
    if (!navigator.geolocation) return setNotice("Your browser can't share its location.");
    setNotice("Finding your location…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude: lat, longitude: lon, accuracy } = pos.coords;
        setPoint("start", { lat, lon, label: `My location (±${Math.round(accuracy)} m)` });
        if (accuracy > 300 && inLahore(lat, lon)) setNotice(`Location is only accurate to ~${Math.round(accuracy)} m. Drag pin A if it's off.`);
      },
      () => setNotice("Couldn't get your location. Search or click the map instead."),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  const findRoutes = async (preferred) => {
    if (!start || !dest) return;
    setLoading(true);
    setSeconds(0);
    setError("");
    setSaveMsg("");
    const q = new URLSearchParams({
      start_lat: start.lat,
      start_lon: start.lon,
      dest_lat: dest.lat,
      dest_lon: dest.lon,
      mode: "drive",
      categories: chosen.join(","),
    });
    lastSearch.current = { start, dest };
    try {
      const r = await api(`/route?${q}`);
      setResult(r);
      setConditions(r.conditions);
      const want = preferred === "healthiest" ? "safest" : preferred;
      setSelected(want && r[want] ? want : chosen.length && r.recommended.places.length ? "recommended" : "safest");
      setSaveName(`${start.label.split(" (")[0]} → ${dest.label.split(" (")[0]}`.slice(0, 80));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  // Opened from a saved route: search once the saved preferences have loaded.
  useEffect(() => {
    if (!pendingTrip || !prefsReady || !start || !dest) return;
    const strategy = pendingTrip.strategy;
    setPendingTrip(null);
    navigate(".", { replace: true, state: null }); // a page refresh should not search again
    findRoutes(strategy);
  }, [pendingTrip, prefsReady, start, dest]); // eslint-disable-line react-hooks/exhaustive-deps

  const savePrefs = async () => {
    try {
      await api("/preferences", { method: "PUT", body: { categories: chosen } });
      setPrefsMsg("Saved as your default.");
    } catch (e) {
      setPrefsMsg(e.message);
    }
  };

  const saveRoute = async () => {
    const r = result?.[selected];
    const s = lastSearch.current;
    if (!r || !s) return;
    try {
      await api("/routes", {
        method: "POST",
        body: {
          name: saveName || ROUTE_KINDS[selected].label,
          mode: "drive",
          strategy: selected,
          start_lat: s.start.lat,
          start_lon: s.start.lon,
          dest_lat: s.dest.lat,
          dest_lon: s.dest.lon,
          distance_m: r.distance_m,
          exposure_score: r.exposure_score,
        },
      });
      setSaveMsg("Saved to your routes.");
    } catch (e) {
      setSaveMsg(e.message);
    }
  };

  // A route planned by the trip assistant: show it exactly like a normal search result.
  const applyAssistantRoute = useCallback((p) => {
    setNotice("");
    setError("");
    setSaveMsg("");
    setStart(p.start);
    setDest(p.dest);
    setActive("dest");
    if (p.categories) setChosen(p.categories);
    setResult(p.route);
    setConditions(p.route.conditions);
    setSelected(p.strategy);
    lastSearch.current = { start: p.start, dest: p.dest };
    setSaveName(`${p.start.label} → ${p.dest.label}`.slice(0, 80));
  }, []);

  const fitPadding = useMemo(() => {
    const wide = typeof window !== "undefined" && window.innerWidth >= 1024;
    if (!wide) return { top: 40, bottom: 40, left: 30, right: 30 };
    return { top: 60, bottom: 60, left: 440, right: assistantOpen ? 430 : 70 }; // keep routes clear of the chat panel
  }, [assistantOpen]);

  const shownPlaces = result?.[selected]?.places ?? [];

  return (
    <div className="relative lg:h-[calc(100dvh-4rem)]">
      {/* map: full area on desktop, top part on phones */}
      <div className="relative h-[58dvh] overflow-hidden lg:absolute lg:inset-0 lg:h-auto">
        <PlannerMap
          start={start}
          dest={dest}
          onPick={onPick}
          onDragPin={onDragPin}
          result={result}
          selected={selected}
          onSelectRoute={setSelected}
          places={shownPlaces}
          hazards={hazards}
          focus={focus}
          fitPadding={fitPadding}
        />
        <div className="pointer-events-none absolute bottom-8 left-1/2 -translate-x-1/2 rounded-full border border-line bg-ink-950/80 px-3 py-1 text-xs text-zinc-300 backdrop-blur lg:left-[calc(50%+200px)]">
          Click the map to set <span className="font-semibold text-white">{active === "start" ? "A (start)" : "B (destination)"}</span>
        </div>
      </div>

      {/* control panel */}
      <aside className="relative z-10 flex flex-col gap-5 border-t border-line bg-ink-900 p-4 lg:absolute lg:bottom-4 lg:left-4 lg:top-4 lg:w-[400px] lg:overflow-y-auto lg:[scrollbar-color:rgba(255,255,255,0.15)_transparent] lg:[scrollbar-width:thin] lg:rounded-3xl lg:border lg:bg-ink-900/95 lg:p-5 lg:shadow-2xl lg:shadow-black/60 lg:backdrop-blur-xl">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-accent-soft">Lahore, Pakistan · Drive</p>
          <h1 className="mt-1 text-xl font-semibold text-white">Plan a trip</h1>
        </div>

        <section className="space-y-2">
          <PlaceInput letter="A" color="var(--color-accent)" label="Start" value={start} active={active === "start"} onActivate={() => setActive("start")} onChoose={(p) => setPoint("start", p)} onClear={() => setPoint("start", null)} />
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => {
                setStart(dest);
                setDest(start);
                setResult(null);
              }}
              disabled={!start && !dest}
              className="rounded-full border border-line px-3 py-0.5 text-xs text-zinc-400 hover:text-white disabled:opacity-40"
              aria-label="Swap start and destination"
            >
              <ArrowUpDown className="-mt-0.5 mr-1 inline size-3" aria-hidden="true" />swap
            </button>
          </div>
          <PlaceInput letter="B" color="#ffffff" label="Destination" value={dest} active={active === "dest"} onActivate={() => setActive("dest")} onChoose={(p) => setPoint("dest", p)} onClear={() => setPoint("dest", null)} />
          <div className="flex flex-wrap gap-1.5 pt-1">
            <button type="button" onClick={myLocation} className="rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 text-xs text-accent-soft hover:bg-accent/20">
              <LocateFixed className="-mt-0.5 mr-1 inline size-3.5" aria-hidden="true" />My location
            </button>
            {LANDMARKS.map((l) => (
              <button
                key={l.name}
                type="button"
                onClick={() => setPoint(active, { lat: l.lat, lon: l.lon, label: l.name })}
                className="rounded-full border border-line bg-white/[0.03] px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/[0.08] hover:text-white"
              >
                {l.name}
              </button>
            ))}
          </div>
          <Alert kind="info">{notice}</Alert>
        </section>

        <section>
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold text-white">Places you like</h2>
            <button type="button" onClick={savePrefs} className="text-xs text-accent-soft hover:text-white">
              Save as default
            </button>
          </div>
          <p className="mt-0.5 text-xs text-zinc-500">The recommended route passes these. Changes here are just for this trip.</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {categories.map((c) => {
              const on = chosen.includes(c.key);
              return (
                <button
                  key={c.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setChosen((cur) => (on ? cur.filter((k) => k !== c.key) : [...cur, c.key]));
                    setPrefsMsg("");
                  }}
                  className={`rounded-full px-3 py-1 text-xs transition ${on ? "bg-accent text-on-accent shadow-[0_0_16px_rgb(var(--glow)/0.5)]" : "border border-line bg-white/[0.03] text-zinc-400 hover:text-white"}`}
                >
                  <CategoryIcon kind={c.key} className="-mt-0.5 mr-1 inline size-3.5" />
                  {c.label}
                </button>
              );
            })}
          </div>
          {prefsMsg && <p className="mt-1.5 text-xs text-zinc-400">{prefsMsg}</p>}
        </section>

        <button
          type="button"
          onClick={() => findRoutes()}
          disabled={!start || !dest || loading}
          className="relative inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm font-semibold text-on-accent shadow-[0_10px_40px_-10px_rgb(var(--glow)/0.9)] transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading && <span className="size-4 animate-spin rounded-full border-2 border-current/30 border-t-current" />}
          {loading ? `Finding routes… ${seconds}s` : !start ? "Set a start point" : !dest ? "Set a destination" : "Find routes"}
        </button>
        {loading && seconds > 8 && <p className="-mt-3 text-xs text-zinc-500">The first search after the server starts loads the Lahore road map, which can take a little while.</p>}
        <Alert>{error}</Alert>

        {result && (
          <section className="space-y-2">
            {Object.keys(ROUTE_KINDS).map((k) => (
              <RouteCard key={k} kind={k} route={result[k]} shortest={result.shortest} selected={selected === k} onSelect={() => setSelected(k)} />
            ))}
            {result.places_note && <Alert kind="info">{result.places_note}</Alert>}
            {selected === "recommended" && !chosen.length && <p className="text-xs text-zinc-500">Pick some places you like above to get a recommended route.</p>}
          </section>
        )}

        {result && shownPlaces.length > 0 && (
          <section>
            <h2 className="text-sm font-semibold text-white">On the way ({ROUTE_KINDS[selected].label.toLowerCase()})</h2>
            <p className="mt-0.5 text-[11px] text-zinc-500">Hover a stack to fan it open · click a card to see it on the map</p>
            <PlacesFan places={shownPlaces} labelOf={(k) => categories.find((c) => c.key === k)?.label ?? k} onFocus={(p) => setFocus({ lat: p.lat, lon: p.lon, t: Date.now() })} />
            <p className="mt-1.5 text-[11px] text-zinc-500">
              Places: Powered by <a className="underline" href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Geoapify</a> · © OpenStreetMap contributors
            </p>
          </section>
        )}

        {result && (
          <section className="flex gap-2">
            <input
              aria-label="Route name"
              value={saveName}
              maxLength={80}
              onChange={(e) => setSaveName(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-line bg-white/[0.03] px-3 py-2 text-sm text-white outline-none focus:border-accent/70"
            />
            <button type="button" onClick={saveRoute} className="rounded-lg border border-line bg-white/[0.05] px-3 py-2 text-sm text-white hover:bg-white/[0.1]">
              Save
            </button>
          </section>
        )}
        {saveMsg && (
          <p className="-mt-3 text-xs text-zinc-400">
            {saveMsg} {saveMsg.startsWith("Saved") && <Link to="/saved" className="text-accent-soft underline">View saved routes</Link>}
          </p>
        )}

        {conditions && (
          <section className="rounded-2xl border border-line bg-white/[0.02] p-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-zinc-400">Air quality</span>
              <span className={`font-semibold ${aqiTone(conditions.category)}`}>
                {conditions.category} {conditions.us_aqi != null && <span className="font-normal text-zinc-400">(AQI {Math.round(conditions.us_aqi)})</span>}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between text-sm">
              <span className="text-zinc-400">Weather</span>
              <span className="text-white">
                {conditions.temperature_c != null && `${Math.round(conditions.temperature_c)}°C`} {conditions.description && <span className="text-zinc-400">· {conditions.description}</span>}
              </span>
            </div>
            <p className="mt-2 text-[11px] text-zinc-500">
              Weather: <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> · Air quality: <a className="underline" href="https://atmosphere.copernicus.eu/" target="_blank" rel="noreferrer">CAMS</a> (via Open-Meteo)
            </p>
          </section>
        )}

        {result && (
          <details className="rounded-2xl border border-line bg-white/[0.02] p-3 text-xs text-zinc-400">
            <summary className="cursor-pointer text-sm text-zinc-300">Technical details (DSA)</summary>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
              {[
                ["Our A* (shortest)", `${result.dsa.own_astar_ms} ms, ${result.dsa.nodes_explored} nodes`],
                ["networkx A*", `${result.dsa.nx_astar_ms} ms`],
                ["Same distance?", result.dsa.distances_match ? "Yes" : "No"],
                ["Safest A*", `${result.dsa.safest_ms} ms, ${result.dsa.safest_nodes_explored} nodes`],
                ["Recommended A*", `${result.dsa.recommended_ms} ms, ${result.dsa.recommended_astar_runs} run(s)`],
                ["Road graph", `${result.dsa.graph_nodes.toLocaleString()} nodes (${result.dsa.graph_source})`],
                ["Hazards used", result.dsa.hazards_considered],
                ["Places used", result.dsa.places_considered],
                ["Air risk factor", result.conditions.env_risk],
              ].map(([k, v]) => (
                <div key={k} className="contents">
                  <dt>{k}</dt>
                  <dd className="text-right text-zinc-200">{v}</dd>
                </div>
              ))}
            </dl>
          </details>
        )}
      </aside>

      <TripAssistant
        open={assistantOpen}
        onOpenChange={setAssistantOpen}
        context={{ start, dest, categories: chosen }}
        onRoute={applyAssistantRoute}
      />
    </div>
  );
}
