// Default "places you like" for the recommended route (saved per user).
// Shows the most chosen places across all users first, then every place type by group.
import { useEffect, useMemo, useState } from "react";
import { Check, TrendingUp } from "lucide-react";
import { Alert, Button, CategoryIcon } from "../components/ui.jsx";
import { api } from "../lib/api.js";
import { FALLBACK_CATEGORIES } from "../lib/trip.js";

const TOP_N = 4;

export default function Preferences() {
  const [categories, setCategories] = useState(FALLBACK_CATEGORIES);
  const [chosen, setChosen] = useState([]);
  const [saved, setSaved] = useState([]);
  const [msg, setMsg] = useState({ kind: "info", text: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api("/place-categories").then(setCategories).catch(() => {});
    api("/preferences")
      .then((r) => {
        setChosen(r.categories);
        setSaved(r.categories);
      })
      .catch((e) => setMsg({ kind: "error", text: e.message }));
  }, []);

  // Most chosen: sort by how many users picked each kind. O(k log k), k = 16 kinds.
  const popular = useMemo(
    () => [...categories].filter((c) => c.chosen_by > 0).sort((a, b) => b.chosen_by - a.chosen_by).slice(0, TOP_N),
    [categories],
  );

  // Group the kinds for display, keeping the server's order. O(k).
  const groups = useMemo(() => {
    const m = new Map();
    for (const c of categories) {
      const g = c.group ?? "Other";
      if (!m.has(g)) m.set(g, []);
      m.get(g).push(c);
    }
    return [...m.entries()];
  }, [categories]);

  const toggle = (key) => setChosen((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));
  const dirty = chosen.length !== saved.length || chosen.some((k) => !saved.includes(k));

  const save = async () => {
    setBusy(true);
    try {
      const r = await api("/preferences", { method: "PUT", body: { categories: chosen } });
      setChosen(r.categories);
      setSaved(r.categories);
      setMsg({ kind: "success", text: "Saved. New trips start with these." });
      api("/place-categories").then(setCategories).catch(() => {}); // refresh the "most chosen" counts
    } catch (e) {
      setMsg({ kind: "error", text: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-6 py-12 pb-32">
      <p className="text-xs font-medium uppercase tracking-[0.25em] text-accent-soft">Preferences</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Places you like</h1>
      <p className="mt-2 text-sm text-zinc-400">The recommended route bends a little to pass these. You can still change them for a single trip in the planner.</p>

      {popular.length > 0 && (
        <section className="mt-8 rounded-3xl border border-line bg-gradient-to-br from-accent/10 via-transparent to-transparent p-5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="flex items-center gap-2 font-semibold text-white">
              <TrendingUp className="size-4 text-accent-soft" aria-hidden="true" /> Most chosen
            </h2>
            <p className="text-xs text-zinc-500">by TripPlanner users</p>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {popular.map((c, i) => {
              const on = chosen.includes(c.key);
              return (
                <button
                  key={c.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(c.key)}
                  className={`group rounded-2xl border p-3 text-left transition hover:-translate-y-0.5 ${on ? "border-accent/60 bg-accent/10" : "border-line bg-ink-900/60 hover:bg-white/[0.05]"}`}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-semibold text-zinc-500">#{i + 1}</span>
                    <span className="grid size-9 place-items-center rounded-xl bg-accent/10 text-accent-soft">
                      <CategoryIcon kind={c.key} className="size-[18px]" />
                    </span>
                    <span className="flex-1 text-sm font-medium text-white">{c.label}</span>
                    <span className="text-xs text-zinc-400">{c.share}%</span>
                    <span className={`grid size-5 place-items-center rounded-full text-[11px] ${on ? "bg-accent text-on-accent" : "border border-white/20"}`}>{on && <Check className="size-3" strokeWidth={3} />}</span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                    <div className="h-full rounded-full bg-gradient-to-r from-accent to-accent-soft transition-all duration-700" style={{ width: `${Math.max(4, c.share)}%` }} />
                  </div>
                  <p className="mt-1.5 text-[11px] text-zinc-500">
                    chosen by {c.chosen_by} {c.chosen_by === 1 ? "person" : "people"}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {groups.map(([group, items]) => (
        <section key={group} className="mt-8">
          <h2 className="text-xs font-medium uppercase tracking-[0.2em] text-zinc-500">{group}</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {items.map((c) => {
              const on = chosen.includes(c.key);
              return (
                <button
                  key={c.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(c.key)}
                  className={`group relative flex flex-col items-start gap-3 rounded-2xl border p-4 text-left transition duration-300 hover:-translate-y-0.5 ${
                    on ? "border-accent/60 bg-accent/10 shadow-[0_10px_40px_-16px_rgb(var(--glow)/0.9)]" : "border-line bg-white/[0.02] hover:bg-white/[0.05]"
                  }`}
                >
                  <span className="grid size-11 place-items-center rounded-2xl bg-accent/10 text-accent-soft transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6">
                    <CategoryIcon kind={c.key} className="size-5" />
                  </span>
                  <span className="text-sm font-medium text-white">{c.label}</span>
                  <span className={`absolute right-3 top-3 grid size-5 place-items-center rounded-full text-[11px] ${on ? "bg-accent text-on-accent" : "border border-white/20"}`}>{on && <Check className="size-3" strokeWidth={3} />}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}

      <div className="sticky bottom-4 z-10 mt-8 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-ink-900/90 p-3 shadow-2xl backdrop-blur">
        <Button onClick={save} busy={busy} disabled={!dirty}>
          {dirty ? "Save preferences" : "Saved"}
        </Button>
        <span className="text-xs text-zinc-400">{chosen.length} selected</span>
        {chosen.length > 0 && (
          <button type="button" onClick={() => setChosen([])} className="text-xs text-zinc-500 hover:text-white">
            Clear all
          </button>
        )}
        <div className="w-full sm:ml-auto sm:w-auto">
          <Alert kind={msg.kind}>{msg.text}</Alert>
        </div>
      </div>
    </div>
  );
}
