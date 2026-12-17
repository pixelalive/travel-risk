// Hazard reports: see what other people reported around Lahore (live map + list),
// report a new hazard by clicking the map, and remove your own reports when the road is clear.
// Reports change the "Shortest + safest" route and expire by themselves.
import { useCallback, useEffect, useMemo, useState } from "react";
import { LocateFixed, Route, X } from "lucide-react";
import HazardMap from "../components/HazardMap.jsx";
import { Alert, Button } from "../components/ui.jsx";
import { api } from "../lib/api.js";
import { HAZARD_STYLE, LAHORE_CENTER, hazardStyle, inLahore, km, timeAgo, timeLeft } from "../lib/trip.js";

const FALLBACK_TYPES = [
  { kind: "accident", label: "Accident", hours: 3 },
  { kind: "flooding", label: "Flooded road", hours: 12 },
  { kind: "smoke", label: "Smoke / burning", hours: 6 },
  { kind: "dust", label: "Heavy dust", hours: 6 },
  { kind: "construction", label: "Construction", hours: 72 },
  { kind: "traffic_jam", label: "Traffic jam (fumes)", hours: 2 },
  { kind: "other", label: "Other hazard", hours: 6 },
];
const NOTE_MAX = 200;

export default function Hazards() {
  const [types, setTypes] = useState(FALLBACK_TYPES);
  const [hazards, setHazards] = useState([]);
  const [mine, setMine] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [selectedId, setSelectedId] = useState(null);
  const [focus, setFocus] = useState(null);
  const [pick, setPick] = useState(null);
  const [kind, setKind] = useState("accident");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ kind: "info", text: "" });
  const [confirmId, setConfirmId] = useState(null);

  const load = useCallback(async () => {
    try {
      const [all, own] = await Promise.all([
        api(`/hazards?lat=${LAHORE_CENTER.lat}&lon=${LAHORE_CENTER.lon}&radius_km=20`),
        api("/hazards/mine"),
      ]);
      setHazards(all);
      setMine(own);
    } catch (e) {
      setMsg({ kind: "error", text: e.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    api("/hazard-types").then(setTypes).catch(() => {});
    load();
    const t = setInterval(load, 60_000); // reports come and go; refresh every minute
    return () => clearInterval(t);
  }, [load]);

  const mineIds = useMemo(() => new Set(mine.map((h) => h.id)), [mine]);

  // Counts per kind for the filter chips: one O(n) pass with a hash map.
  const counts = useMemo(() => {
    const c = {};
    for (const h of hazards) c[h.kind] = (c[h.kind] ?? 0) + 1;
    return c;
  }, [hazards]);

  const shown = useMemo(() => {
    const list = filter === "all" ? hazards : filter === "mine" ? hazards.filter((h) => mineIds.has(h.id)) : hazards.filter((h) => h.kind === filter);
    return [...list].sort((a, b) => b.created_at - a.created_at); // newest first, O(n log n)
  }, [hazards, filter, mineIds]);

  const select = useCallback((id) => {
    setSelectedId(id);
    document.getElementById(`hz-${id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, []);

  const onPick = useCallback((p) => {
    if (!p.inside) {
      setMsg({ kind: "error", text: "Only places inside Lahore can be reported for now." });
      return;
    }
    setPick({ lat: p.lat, lon: p.lon });
    setMsg({ kind: "info", text: "" });
  }, []);

  const useMyLocation = () => {
    if (!navigator.geolocation) return setMsg({ kind: "error", text: "Your browser can't share its location." });
    setMsg({ kind: "info", text: "Finding your location…" });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude: lat, longitude: lon } = pos.coords;
        if (!inLahore(lat, lon)) return setMsg({ kind: "error", text: "You seem to be outside Lahore. Click the map instead." });
        setPick({ lat, lon });
        setFocus({ lat, lon, t: Date.now() });
        setMsg({ kind: "info", text: "" });
      },
      () => setMsg({ kind: "error", text: "Couldn't get your location. Click the map instead." }),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!pick) return setMsg({ kind: "error", text: "First click the map where the hazard is." });
    setBusy(true);
    try {
      const h = await api("/hazards", { method: "POST", body: { kind, lat: pick.lat, lon: pick.lon, note } });
      setPick(null);
      setNote("");
      await load();
      setSelectedId(h.id);
      setMsg({ kind: "success", text: `Thanks! "${h.label}" is on the map. Safest routes now avoid it until it expires (${timeLeft(h.expires_at)}).` });
    } catch (err) {
      setMsg({ kind: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id) => {
    try {
      await api(`/hazards/${id}`, { method: "DELETE" });
      setConfirmId(null);
      await load();
      setMsg({ kind: "success", text: "Report removed. Thanks for keeping the map up to date." });
    } catch (err) {
      setMsg({ kind: "error", text: err.message });
    }
  };

  const typeOf = (k) => types.find((t) => t.kind === k) ?? FALLBACK_TYPES.find((t) => t.kind === k);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.25em] text-accent-soft">Hazard reports</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">What's happening on the roads</h1>
          <p className="mt-2 max-w-2xl text-sm text-zinc-400">
            Reports from people in Lahore. The <span className="text-emerald-300">Shortest + safest</span> route steers around them, and each one disappears on its own after a few hours.
          </p>
        </div>
        <div className="flex gap-3">
          <Stat value={hazards.length} label="active now" />
          <Stat value={mine.length} label="yours" />
        </div>
      </div>

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* Map */}
        <div className="relative h-[420px] overflow-hidden rounded-3xl border border-line bg-ink-900 shadow-[0_30px_80px_-40px_rgb(var(--glow)/0.6)] sm:h-[520px] lg:h-[640px]">
          <HazardMap hazards={hazards} mineIds={mineIds} selectedId={selectedId} onSelect={select} pick={pick} onPick={onPick} focus={focus} />
          <div className="pointer-events-none absolute left-3 top-3 mr-16 rounded-2xl border border-line bg-ink-950/80 px-3 py-2 text-xs text-zinc-300 backdrop-blur">
            {pick ? "Drag the pin to adjust, then send the report." : "Click the map to report a hazard there."}
          </div>
        </div>

        {/* Report form */}
        <form onSubmit={submit} className="rounded-3xl border border-line bg-ink-900/80 p-5 lg:sticky lg:top-6 lg:row-span-2 lg:self-start">
          <h2 className="text-lg font-semibold text-white">Report a hazard</h2>
          <p className="mt-1 text-xs text-zinc-500">Only report what you can see. Fake reports make routes worse for everyone.</p>

          <fieldset className="mt-4">
            <legend className="text-sm font-medium text-zinc-300">What is it?</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {types.map((t) => {
                const s = hazardStyle(t.kind);
                const on = kind === t.kind;
                return (
                  <button
                    key={t.kind}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setKind(t.kind)}
                    style={on ? { borderColor: s.color, boxShadow: `0 10px 30px -14px ${s.color}` } : undefined}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition hover:-translate-y-0.5 ${on ? "bg-white/[0.07] text-white" : "border-line bg-white/[0.02] text-zinc-300 hover:bg-white/[0.05]"}`}
                  >
                    <s.icon className="size-4 shrink-0" style={{ color: s.color }} aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{t.label}</span>
                      <span className="block text-[10px] text-zinc-500">lasts {t.hours} h</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="mt-4">
            <p className="text-sm font-medium text-zinc-300">Where?</p>
            <div className="mt-2 flex items-center gap-2 rounded-xl border border-line bg-white/[0.02] px-3 py-2.5 text-xs">
              <span className={`size-2 rounded-full ${pick ? "bg-accent" : "bg-zinc-600"}`} />
              <span className="flex-1 text-zinc-300">{pick ? `${pick.lat.toFixed(5)}, ${pick.lon.toFixed(5)}` : "Click the map to place the pin"}</span>
              {pick && (
                <button type="button" onClick={() => setPick(null)} className="text-zinc-500 hover:text-white" aria-label="Clear location">
                  <X className="size-3.5" />
                </button>
              )}
            </div>
            <button type="button" onClick={useMyLocation} className="mt-2 text-xs text-accent-soft hover:text-white">
              <LocateFixed className="-mt-0.5 mr-1 inline size-3.5" aria-hidden="true" />Use my location
            </button>
          </div>

          <div className="mt-4">
            <label htmlFor="hz-note" className="text-sm font-medium text-zinc-300">
              Details <span className="font-normal text-zinc-500">(optional)</span>
            </label>
            <textarea
              id="hz-note"
              rows={3}
              maxLength={NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Two lanes blocked near the underpass"
              className="mt-2 block w-full resize-none rounded-xl border border-line bg-white/[0.03] px-3 py-2 text-sm text-white placeholder:text-zinc-600 outline-none focus:border-accent/70 focus:ring-4 focus:ring-accent/15"
            />
            <p className="mt-1 text-right text-[10px] text-zinc-600">
              {note.length}/{NOTE_MAX}
            </p>
          </div>

          <Button type="submit" busy={busy} disabled={!pick} className="mt-2 w-full">
            Send report
          </Button>
          <div className="mt-3">
            <Alert kind={msg.kind}>{msg.text}</Alert>
          </div>
        </form>

        {/* List */}
        <section aria-label="Active hazards">
          <div className="flex max-w-full gap-1 overflow-x-auto whitespace-nowrap rounded-full border border-line bg-white/[0.03] p-1 [scrollbar-width:none]" role="tablist" aria-label="Filter hazards">
            <Chip on={filter === "all"} onClick={() => setFilter("all")} label="All" count={hazards.length} />
            <Chip on={filter === "mine"} onClick={() => setFilter("mine")} label="Mine" count={mine.length} />
            {Object.keys(HAZARD_STYLE)
              .filter((k) => counts[k])
              .map((k) => (
                <Chip key={k} on={filter === k} onClick={() => setFilter(k)} icon={HAZARD_STYLE[k].icon} label={typeOf(k)?.label ?? k} count={counts[k]} />
              ))}
          </div>

          {loading ? (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <li key={i} className="h-24 animate-pulse rounded-2xl border border-line bg-white/[0.03]" />
              ))}
            </ul>
          ) : shown.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-line px-6 py-10 text-center">
              <Route className="mx-auto size-8 text-accent-soft" aria-hidden="true" />
              <p className="mt-2 font-medium text-white">{filter === "all" ? "All clear in Lahore" : "Nothing here"}</p>
              <p className="mt-1 text-sm text-zinc-500">{filter === "all" ? "No active hazard reports right now. Seen something? Click the map to report it." : "No active reports match this filter."}</p>
            </div>
          ) : (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {shown.map((h) => {
                const s = hazardStyle(h.kind);
                const isMine = mineIds.has(h.id);
                const on = selectedId === h.id;
                return (
                  <li
                    key={h.id}
                    id={`hz-${h.id}`}
                    style={on ? { borderColor: s.color } : undefined}
                    className={`group relative overflow-hidden rounded-2xl border bg-ink-900/80 p-4 transition ${on ? "shadow-[0_16px_40px_-20px_rgba(255,255,255,0.4)]" : "border-line hover:border-white/20"}`}
                  >
                    <span className="pointer-events-none absolute -right-8 -top-8 size-24 rounded-full opacity-20 blur-2xl" style={{ background: s.color }} />
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(h.id);
                        setFocus({ lat: h.lat, lon: h.lon, t: Date.now() });
                      }}
                      className="relative flex w-full items-start gap-3 text-left"
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl text-lg" style={{ background: `${s.color}22`, boxShadow: `inset 0 0 0 1px ${s.color}66` }}>
                        <s.icon className="size-5" style={{ color: s.color }} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate font-medium text-white">{h.label}</span>
                          {isMine && <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[10px] text-accent-soft">yours</span>}
                        </span>
                        {h.note && <span className="mt-0.5 line-clamp-2 block text-xs text-zinc-400">{h.note}</span>}
                        <span className="mt-1 block text-[11px] text-zinc-500">
                          {timeAgo(h.created_at)} · {timeLeft(h.expires_at)}
                          {h.distance_m != null && ` · ${km(h.distance_m)} from centre`}
                        </span>
                      </span>
                    </button>
                    {isMine && (
                      <div className="relative mt-3 flex justify-end gap-2">
                        {confirmId === h.id ? (
                          <>
                            <button type="button" onClick={() => setConfirmId(null)} className="rounded-lg border border-line px-3 py-1 text-xs text-zinc-300 hover:bg-white/[0.06]">
                              Keep
                            </button>
                            <button type="button" onClick={() => remove(h.id)} className="rounded-lg bg-red-500/90 px-3 py-1 text-xs font-medium text-white hover:bg-red-500">
                              Yes, remove
                            </button>
                          </>
                        ) : (
                          <button type="button" onClick={() => setConfirmId(h.id)} className="rounded-lg border border-line px-3 py-1 text-xs text-zinc-300 hover:bg-white/[0.06]">
                            Road is clear, remove
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-6 text-[11px] text-zinc-600">Reports are anonymous: other people see the hazard, never who reported it. Showing up to 200 within 20 km of central Lahore.</p>
        </section>
      </div>
    </div>
  );
}

function Stat({ value, label }) {
  return (
    <div className="rounded-2xl border border-line bg-white/[0.03] px-4 py-2 text-center">
      <p className="text-xl font-semibold text-white">{value}</p>
      <p className="text-[11px] text-zinc-500">{label}</p>
    </div>
  );
}

function Chip({ on, onClick, label, count, icon: ChipIcon }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={onClick}
      className={`shrink-0 rounded-full px-3 py-1 text-xs transition ${on ? "bg-white text-ink-900" : "text-zinc-400 hover:text-white"}`}
    >
      {ChipIcon && <ChipIcon className="-mt-0.5 mr-1 inline size-3.5" aria-hidden="true" />}
      {label} <span className={on ? "text-zinc-500" : "text-zinc-600"}>{count}</span>
    </button>
  );
}
