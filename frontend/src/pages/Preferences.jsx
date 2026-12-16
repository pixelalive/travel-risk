// Default "places you like" for the recommended route (saved per user).
import { useEffect, useState } from "react";
import { Alert, Button } from "../components/ui.jsx";
import { api } from "../lib/api.js";
import { FALLBACK_CATEGORIES } from "../lib/trip.js";

export default function Preferences() {
  const [categories, setCategories] = useState(FALLBACK_CATEGORIES);
  const [chosen, setChosen] = useState([]);
  const [msg, setMsg] = useState({ kind: "info", text: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api("/place-categories").then(setCategories).catch(() => {});
    api("/preferences")
      .then((r) => setChosen(r.categories))
      .catch((e) => setMsg({ kind: "error", text: e.message }));
  }, []);

  const save = async () => {
    setBusy(true);
    try {
      const r = await api("/preferences", { method: "PUT", body: { categories: chosen } });
      setChosen(r.categories);
      setMsg({ kind: "success", text: "Saved. New trips start with these." });
    } catch (e) {
      setMsg({ kind: "error", text: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-6 py-12">
      <p className="text-xs font-medium uppercase tracking-[0.25em] text-accent-soft">Preferences</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Places you like</h1>
      <p className="mt-2 text-sm text-zinc-400">The recommended route bends a little to pass these. You can still change them for a single trip in the planner.</p>
      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        {categories.map((c) => {
          const on = chosen.includes(c.key);
          return (
            <button
              key={c.key}
              type="button"
              aria-pressed={on}
              onClick={() => setChosen((cur) => (on ? cur.filter((k) => k !== c.key) : [...cur, c.key]))}
              className={`flex items-center justify-between rounded-2xl border p-4 text-left transition duration-300 hover:-translate-y-0.5 ${
                on ? "border-accent/60 bg-accent/10 shadow-[0_10px_40px_-16px_rgba(124,108,255,0.9)]" : "border-line bg-white/[0.02] hover:bg-white/[0.05]"
              }`}
            >
              <span className="text-sm font-medium text-white">{c.label}</span>
              <span className={`grid size-5 place-items-center rounded-full text-[11px] ${on ? "bg-accent text-white" : "border border-white/20"}`}>{on ? "✓" : ""}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-6 flex items-center gap-3">
        <Button onClick={save} busy={busy}>
          Save preferences
        </Button>
        <span className="text-xs text-zinc-500">{chosen.length} selected</span>
      </div>
      <div className="mt-4">
        <Alert kind={msg.kind}>{msg.text}</Alert>
      </div>
    </div>
  );
}
