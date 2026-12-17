// Dashboard after login: the spinning globe in the middle. Clicking Lahore flies in and opens the planner.
import { useCallback, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import Globe from "../components/Globe.jsx";
import { Icon } from "../components/Layout.jsx";
import { useAuth } from "../lib/auth.jsx";

const MODES = [
  { title: "Shortest", text: "The quickest way from A to B.", icon: "route" },
  { title: "Shortest + safest", text: "Avoids reported hazards, bad weather, smog and risky roads.", icon: "alert" },
  { title: "Recommended", text: "Passes places you like: cafes, parks, food and more.", icon: "sliders" },
];

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const globe = useRef(null);
  const enter = useCallback(() => navigate("/planner"), [navigate]);
  const firstName = user?.name?.split(" ")[0] || "traveller";

  return (
    <div className="bg-dots relative flex flex-col items-center overflow-hidden px-4 pb-16 pt-10 md:px-8">
      <div className="pointer-events-none absolute left-1/2 top-[45%] size-[720px] max-w-[140vw] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/10 blur-[140px]" />

      <p className="relative text-xs font-medium uppercase tracking-[0.25em] text-accent-soft">Dashboard</p>
      <h1 className="relative mt-3 text-center text-3xl font-semibold tracking-tight text-white md:text-5xl">
        Where to today, {firstName}?
      </h1>
      <p className="relative mt-3 max-w-xl text-center text-sm text-zinc-400 md:text-base">
        Drag the globe to spin it. <span className="font-medium text-zinc-200">Only Lahore, Pakistan is available for now</span>, and more cities are
        coming soon. Click <span className="text-accent-soft">Lahore</span> to start planning.
      </p>

      <Globe apiRef={globe} onEnterLahore={enter} className="relative -my-4 w-full max-w-[640px]" />

      <div className="relative flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={() => (globe.current ? globe.current.flyToLahore() : enter())}
          className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-on-accent shadow-[0_8px_30px_-6px_rgb(var(--glow)/0.8)] transition hover:bg-accent-hover"
        >
          <Icon name="route" className="size-4" /> Plan a trip in Lahore
        </button>
        <Link
          to="/preferences"
          className="inline-flex items-center gap-2 rounded-full border border-line bg-white/[0.03] px-5 py-2.5 text-sm text-zinc-200 transition hover:bg-white/[0.07]"
        >
          <Icon name="sliders" className="size-4" /> Set your preferences
        </Link>
      </div>

      <ul className="relative mt-12 grid w-full max-w-4xl gap-3 sm:grid-cols-3">
        {MODES.map((m) => (
          <li key={m.title} className="rounded-2xl border border-line bg-ink-900/70 p-5 backdrop-blur transition hover:border-accent/40 hover:bg-ink-850">
            <span className="grid size-9 place-items-center rounded-lg bg-accent/15 text-accent-soft">
              <Icon name={m.icon} className="size-[18px]" />
            </span>
            <h2 className="mt-4 text-sm font-semibold text-white">{m.title}</h2>
            <p className="mt-1 text-sm text-zinc-400">{m.text}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
