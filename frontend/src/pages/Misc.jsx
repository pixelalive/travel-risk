// Public home page, "coming next" placeholders, and the 404 page.
import { Link } from "react-router-dom";
import Globe from "../components/Globe.jsx";
import { PublicShell } from "../components/Layout.jsx";

export function Home() {
  return (
    <PublicShell>
      <section className="bg-dots relative flex flex-1 items-center overflow-hidden">
        <div className="pointer-events-none absolute right-0 top-1/2 size-[640px] -translate-y-1/2 rounded-full bg-accent/15 blur-[140px]" />
        <div className="relative mx-auto grid w-full max-w-6xl items-center gap-6 px-6 py-12 md:grid-cols-2">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-line bg-white/[0.03] px-3 py-1 text-xs text-zinc-300">
              <span className="size-1.5 rounded-full bg-emerald-400" /> Now available in Lahore, Pakistan
            </p>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-white md:text-6xl">
              Trips that are short, <span className="text-accent-soft">safe</span>, and worth it.
            </h1>
            <p className="mt-5 max-w-md text-zinc-400">
              Pick the shortest route, the safest one around accidents, floods, smog and bad weather, or a recommended route that passes places you love.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/signup" className="rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-on-accent shadow-[0_8px_30px_-6px_rgb(var(--glow)/0.8)] hover:bg-accent-hover">
                Get started free
              </Link>
              <Link to="/login" className="rounded-full border border-line bg-white/[0.03] px-5 py-2.5 text-sm text-zinc-200 hover:bg-white/[0.07]">
                Log in
              </Link>
            </div>
          </div>
          <Globe interactive className="mx-auto w-full max-w-[540px]" />
        </div>
      </section>
    </PublicShell>
  );
}

export function ComingNext({ title }) {
  return (
    <div className="mx-auto max-w-3xl px-6 py-16">
      <h1 className="text-2xl font-semibold text-white">{title}</h1>
      <div className="mt-6 rounded-2xl border border-dashed border-line bg-white/[0.02] p-8 text-sm text-zinc-400">
        This page is being rebuilt for the new trip planner. It is coming next.
      </div>
    </div>
  );
}

export function NotFound() {
  return (
    <PublicShell>
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
        <p className="text-7xl font-bold tracking-tighter text-white/10">404</p>
        <h1 className="mt-2 text-xl font-semibold text-white">This page went off the map</h1>
        <Link to="/" className="mt-6 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-on-accent hover:bg-accent-hover">
          Back home
        </Link>
      </div>
    </PublicShell>
  );
}
