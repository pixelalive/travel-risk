// Trip assistant chat (planner page). Sends the visible conversation + planner state to
// POST /api/assistant; when the reply includes a planned route, the planner draws it.
// The AI never plans routes itself: the backend runs TripPlanner's own A* through tools.
import { ArrowUp, CloudSun, Coffee, MapPin, Route, Search, ShieldCheck, TreePine, TriangleAlert, Wind, X, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { ROUTE_KINDS, km, mins } from "../lib/trip.js";

const STORE = "tp-assistant-chat";
const HISTORY = 12;
const MAX_CHARS = 2000;

const SUGGESTIONS = [
  { icon: ShieldCheck, text: "Safest way from Liberty Market to Badshahi Mosque" },
  { icon: Coffee, text: "From Emporium Mall to Packages Mall, past a good cafe" },
  { icon: Zap, text: "Fastest route from Gaddafi Stadium to Lahore Fort" },
  { icon: Wind, text: "Is the air OK for a drive to Minar-e-Pakistan right now?" },
  { icon: TriangleAlert, text: "Any hazards near Jilani Park right now?" },
];

const STEPS = {
  search_place: { icon: Search, label: "found places" },
  plan_routes: { icon: Route, label: "planned routes" },
  get_conditions: { icon: CloudSun, label: "checked air & weather" },
  list_hazards: { icon: TriangleAlert, label: "checked hazards" },
};

// Glowing glass orb (CSS in index.css). thinking = faster spin + pulse.
export function AssistantOrb({ size = 40, thinking = false }) {
  return (
    <span className="orb" data-thinking={thinking} style={{ "--s": `${size}px`, "--rim": `${Math.max(2, size * 0.045)}px` }} aria-hidden="true">
      <span className="orb-halo" />
      <span className="orb-glass">
        <span className="orb-wisp" />
        <span className="orb-core" />
      </span>
      <span className="orb-rim" />
    </span>
  );
}

// **bold** only; everything else is plain text (React escapes it, so no HTML injection).
function RichText({ text }) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={i} className="font-semibold text-white">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

function loadChat() {
  try {
    return JSON.parse(sessionStorage.getItem(STORE)) ?? [];
  } catch {
    return [];
  }
}

export default function TripAssistant({ open, onOpenChange, context, onRoute }) {
  const [messages, setMessages] = useState(loadChat);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [status, setStatus] = useState(null); // null = unknown, true/false = key set or not
  const listRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    sessionStorage.setItem(STORE, JSON.stringify(messages.slice(-40)));
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  useEffect(() => {
    if (!open || status !== null) return;
    api("/assistant/status")
      .then((r) => setStatus(r.enabled))
      .catch(() => setStatus(false));
  }, [open, status]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!busy) return undefined;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [busy]);

  // `base` = the conversation to continue from ("Try again" drops the failed exchange first)
  const send = async (text, base = messages) => {
    const content = text.trim().slice(0, MAX_CHARS);
    if (!content || busy) return;
    const next = [...base, { role: "user", content }];
    setMessages(next);
    setInput("");
    setBusy(true);
    setSeconds(0);
    try {
      const history = next
        .filter((m) => !m.error)
        .slice(-HISTORY)
        .map(({ role, content: c }) => ({ role, content: c }));
      const r = await api("/assistant", { method: "POST", body: { messages: history, context } });
      let routeInfo = null;
      if (r.route && r.start && r.dest) {
        onRoute(r);
        const chosen = r.route[r.strategy];
        routeInfo = { strategy: r.strategy, from: r.start.label, to: r.dest.label, distance: chosen.distance_m, minutes: chosen.duration_min };
      }
      setMessages((cur) => [...cur, { role: "assistant", content: r.reply, steps: r.steps, routeInfo }]);
    } catch (e) {
      setMessages((cur) => [...cur, { role: "assistant", content: e.message, error: true, retry: content }]);
    } finally {
      setBusy(false);
    }
  };

  const suggestions = context.start && context.dest ? [{ icon: TreePine, text: "Plan my A to B trip past a park" }, ...SUGGESTIONS] : SUGGESTIONS;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        className="group fixed bottom-5 right-5 z-30 flex items-center gap-2.5 rounded-full border border-line bg-ink-900/90 py-1.5 pl-1.5 pr-4 text-sm font-medium text-white shadow-[0_12px_40px_-10px_rgb(var(--glow)/0.7)] backdrop-blur-xl transition hover:-translate-y-0.5 hover:border-accent/50 lg:absolute lg:bottom-12 lg:right-6"
        aria-label="Open the trip assistant"
      >
        <span className="transition-transform duration-500 group-hover:scale-110">
          <AssistantOrb size={30} />
        </span>
        Trip assistant
      </button>
    );
  }

  return (
    <section
      aria-label="Trip assistant"
      className="fixed inset-x-0 bottom-0 z-40 flex h-[56dvh] flex-col rounded-t-3xl border border-line bg-ink-900/95 shadow-2xl shadow-black/40 backdrop-blur-xl lg:absolute lg:inset-x-auto lg:bottom-16 lg:right-4 lg:top-4 lg:h-auto lg:w-[390px] lg:rounded-3xl"
    >
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <AssistantOrb size={36} thinking={busy} />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-white">Trip assistant</h2>
          <p className="truncate text-[11px] text-zinc-500">{busy ? "Thinking…" : "Ask in your own words · routes come from our A*"}</p>
        </div>
        {messages.length > 0 && (
          <button type="button" onClick={() => setMessages([])} disabled={busy} className="rounded-full px-2.5 py-1 text-xs text-zinc-400 hover:bg-white/[0.06] hover:text-white disabled:opacity-40">
            Clear
          </button>
        )}
        <button type="button" onClick={() => onOpenChange(false)} className="grid size-8 place-items-center rounded-full text-zinc-400 hover:bg-white/[0.06] hover:text-white" aria-label="Close the trip assistant">
          <X className="size-4" />
        </button>
      </header>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4 [scrollbar-width:thin]" aria-live="polite">
        {status === false && (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100">
            The assistant is off. Add <code className="font-semibold">DEEPSEEK_API_KEY</code> to <code>backend/.env</code> and restart the backend.
          </div>
        )}

        {messages.length === 0 && (
          <div>
            <div className="flex flex-col items-center pb-2 pt-3 text-center">
              <AssistantOrb size={92} thinking={busy} />
              <p className="mt-4 max-w-[290px] text-sm text-zinc-300">Tell me where you want to go in Lahore and what matters to you: speed, safety, clean air, or stops along the way.</p>
            </div>
            <p className="mt-4 text-[11px] font-medium uppercase tracking-[0.18em] text-zinc-500">Try asking</p>
            <div className="mt-2 flex flex-col gap-2">
              {suggestions.map((s) => (
                <button
                  key={s.text}
                  type="button"
                  disabled={busy || status === false}
                  onClick={() => send(s.text)}
                  className="group flex items-center gap-2.5 rounded-xl border border-line bg-white/[0.02] px-3 py-2 text-left text-sm text-zinc-200 transition hover:-translate-y-0.5 hover:border-accent/50 hover:bg-accent/10 disabled:opacity-50"
                >
                  <s.icon className="size-4 shrink-0 text-accent-soft transition-transform group-hover:scale-110" aria-hidden="true" />
                  <span>{s.text}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="ml-8 rounded-2xl rounded-br-md bg-accent px-3 py-2 text-sm text-on-accent">
              <p className="whitespace-pre-wrap">{m.content}</p>
            </div>
          ) : (
            <div key={i} className={`mr-4 rounded-2xl rounded-bl-md border px-3 py-2 text-sm ${m.error ? "border-red-500/30 bg-red-500/10 text-red-100" : "border-line bg-white/[0.03] text-zinc-200"}`}>
              {m.steps?.length > 0 && (
                <div className="mb-1.5 flex flex-wrap gap-1">
                  {[...new Set(m.steps)].map((s) => {
                    const step = STEPS[s];
                    return (
                      <span key={s} className="inline-flex items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] text-zinc-400">
                        {step && <step.icon className="size-3" aria-hidden="true" />}
                        {step?.label ?? s}
                      </span>
                    );
                  })}
                </div>
              )}
              <p className="whitespace-pre-wrap leading-relaxed">
                <RichText text={m.content} />
              </p>
              {m.routeInfo && (
                <div className="mt-2 flex items-center gap-2 rounded-xl border border-line bg-ink-950/60 px-2.5 py-2 text-xs">
                  <MapPin className="size-3.5 shrink-0" style={{ color: ROUTE_KINDS[m.routeInfo.strategy]?.color }} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-zinc-300">
                    On the map: <span className="text-white">{ROUTE_KINDS[m.routeInfo.strategy]?.label}</span> · {m.routeInfo.from} → {m.routeInfo.to}
                  </span>
                  <span className="shrink-0 text-zinc-400">
                    {km(m.routeInfo.distance)} · {mins(m.routeInfo.minutes)}
                  </span>
                </div>
              )}
              {m.error && m.retry && i === messages.length - 1 && (
                <button type="button" onClick={() => send(m.retry, messages.slice(0, -2))} className="mt-2 text-xs underline hover:text-white">
                  Try again
                </button>
              )}
            </div>
          ),
        )}

        {busy && (
          <div className="mr-4 flex items-center gap-2.5 rounded-2xl rounded-bl-md border border-line bg-white/[0.03] px-3 py-2.5 text-sm text-zinc-400">
            <AssistantOrb size={20} thinking />
            <span className="tp-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="text-xs">{seconds >= 3 ? `Thinking · ${seconds}s` : "Thinking"}</span>
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="border-t border-line p-3"
      >
        <div className="flex items-end gap-2 rounded-2xl border border-line bg-white/[0.03] p-1.5 focus-within:border-accent/60">
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            maxLength={MAX_CHARS}
            disabled={status === false}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            placeholder="e.g. Safest way to Lahore Fort from Gulberg"
            aria-label="Message the trip assistant"
            className="max-h-28 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-white outline-none placeholder:text-zinc-600 [field-sizing:content]"
          />
          <button type="submit" disabled={busy || !input.trim() || status === false} className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-on-accent transition hover:bg-accent-hover disabled:opacity-40" aria-label="Send">
            <ArrowUp className="size-4" strokeWidth={2.5} />
          </button>
        </div>
        <p className="mt-1.5 text-center text-[10px] text-zinc-600">AI replies can be wrong. Routes, weather and hazards come from TripPlanner's own data. AI by DeepSeek.</p>
      </form>
    </section>
  );
}
