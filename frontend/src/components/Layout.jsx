// Page frames. Header and sidebar are TEMPORARY until the user sends their references.
// The footer follows the user's footer reference (link columns + giant faded wordmark).
import { useEffect, useId, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { Moon, Sun } from "lucide-react";
import { useAuth } from "../lib/auth.jsx";
import { setTheme, useTheme } from "../lib/theme.js";

// TripPlanner logo mark: a route curving from a start dot (A) to a destination pin (B),
// with a faint orbit ring for the globe. Same drawing as public/favicon.svg.
export function LogoMark({ className = "size-8" }) {
  const id = useId();
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6ee7b7" />
          <stop offset="1" stopColor="#047857" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${id})`} />
      <ellipse cx="16" cy="16" rx="11.5" ry="5.2" transform="rotate(-28 16 16)" fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="1.2" />
      <path d="M8.5 23.5C8.5 16.5 22 19.5 22.5 12" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="8.5" cy="23.5" r="2.6" fill="#fff" />
      <path d="M22.5 5.2a4.3 4.3 0 0 1 4.3 4.3c0 3.1-4.3 7.2-4.3 7.2s-4.3-4.1-4.3-7.2a4.3 4.3 0 0 1 4.3-4.3Z" fill="#fff" />
      <circle cx="22.5" cy="9.5" r="1.6" fill="#059669" />
    </svg>
  );
}

// Sun / moon switch for light and dark mode (remembered in this browser).
export function ThemeToggle() {
  const theme = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      className="group relative grid size-9 place-items-center overflow-hidden rounded-full border border-line text-zinc-400 transition hover:border-accent/50 hover:text-white"
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
    >
      <Sun className={`absolute size-[18px] transition duration-500 ${theme === "light" ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-50 opacity-0"}`} aria-hidden="true" />
      <Moon className={`absolute size-[17px] transition duration-500 ${theme === "dark" ? "rotate-0 scale-100 opacity-100" : "rotate-90 scale-50 opacity-0"}`} aria-hidden="true" />
    </button>
  );
}

export function Logo({ to = "/" }) {
  return (
    <Link to={to} className="group flex items-center gap-2.5 font-semibold tracking-tight text-white" aria-label="TripPlanner home">
      <LogoMark className="size-8 drop-shadow-[0_0_14px_rgb(var(--glow)/0.55)] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105" />
      <span className="text-[17px]">
        Trip<span className="text-accent-soft">Planner</span>
      </span>
    </Link>
  );
}

// Small inline icons (no icon library).
const icon = {
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 0c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9m0-18C9.5 5.5 8.5 8.5 8.5 12s1 6.5 3.5 9M3.5 9h17M3.5 15h17",
  route: "M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm12-10a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 17h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16",
  bookmark: "M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1Z",
  alert: "M12 4 2.5 20h19L12 4Zm0 6v4m0 3v.01",
  sliders: "M4 7h10m4 0h2M4 17h4m4 0h8M16 5v4M10 15v4",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6 6 18",
  logout: "M15 17l5-5-5-5m5 5H9m4 8H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h7",
};
export function Icon({ name, className = "size-5" }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={icon[name]} />
    </svg>
  );
}

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: "globe" },
  { to: "/planner", label: "Plan a trip", icon: "route" },
  { to: "/saved", label: "Saved routes", icon: "bookmark" },
  { to: "/hazards", label: "Hazard reports", icon: "alert" },
  { to: "/preferences", label: "Preferences", icon: "sliders" },
  { to: "/profile", label: "Profile", icon: "user" },
];

function Header({ onMenu, menuOpen }) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-40 flex h-16 items-center gap-3 border-b border-line bg-ink-950/80 px-4 backdrop-blur-xl md:px-6">
      <button
        type="button"
        onClick={onMenu}
        className="grid size-9 place-items-center rounded-lg text-zinc-400 hover:bg-white/5 hover:text-white lg:hidden"
        aria-label={menuOpen ? "Close menu" : "Open menu"}
        aria-expanded={menuOpen}
      >
        <Icon name={menuOpen ? "close" : "menu"} />
      </button>
      <Logo to="/dashboard" />
      <span className="ml-2 hidden items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs text-zinc-400 sm:inline-flex">
        <span className="size-1.5 rounded-full bg-emerald-400" /> Lahore, Pakistan
      </span>
      <div className="ml-auto flex items-center gap-3">
        <ThemeToggle />
        <span className="hidden text-sm text-zinc-400 sm:block">{user?.name}</span>
        <span className="grid size-8 place-items-center rounded-full bg-accent/20 text-sm font-semibold text-accent-soft ring-1 ring-accent/40">
          {user?.name?.[0]?.toUpperCase() ?? "?"}
        </span>
        <button
          type="button"
          onClick={async () => {
            await signOut();
            navigate("/login");
          }}
          className="grid size-9 place-items-center rounded-lg text-zinc-400 hover:bg-white/5 hover:text-white"
          aria-label="Log out"
          title="Log out"
        >
          <Icon name="logout" />
        </button>
      </div>
    </header>
  );
}

function Sidebar({ open, onClose }) {
  const { pathname } = useLocation();
  // close the phone drawer after navigating
  useEffect(() => {
    onClose();
  }, [pathname, onClose]);
  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={onClose} aria-hidden="true" />}
      <nav
        aria-label="Main"
        className={`fixed inset-y-0 left-0 z-30 w-64 border-r border-line bg-ink-900 pt-20 transition-transform lg:sticky lg:top-16 lg:z-0 lg:h-[calc(100dvh-4rem)] lg:translate-x-0 lg:bg-transparent lg:pt-6 ${open ? "translate-x-0" : "-translate-x-full"}`}
      >
        <ul className="space-y-1 px-3">
          {NAV.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                className={({ isActive }) =>
                  `relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
                    isActive ? "bg-white/[0.06] text-white before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-accent" : "text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-200"
                  }`
                }
              >
                <Icon name={item.icon} className="size-[18px]" />
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
        <div className="mx-3 mt-6 rounded-xl border border-line bg-white/[0.02] p-3 text-xs text-zinc-400">
          <p className="font-medium text-zinc-200">Only Lahore for now</p>
          <p className="mt-1">More cities are coming soon.</p>
        </div>
      </nav>
    </>
  );
}

const SOURCES = [
  ["Open-Meteo", "https://open-meteo.com/"],
  ["CAMS (Copernicus)", "https://atmosphere.copernicus.eu/"],
  ["OpenStreetMap", "https://www.openstreetmap.org/copyright"],
  ["OpenFreeMap", "https://openfreemap.org/"],
  ["Geoapify", "https://www.geoapify.com/"],
  ["Natural Earth", "https://www.naturalearthdata.com/"],
];

export function Footer({ loggedIn }) {
  const cols = loggedIn
    ? [
        ["App", NAV.slice(0, 4).map((n) => [n.label, n.to])],
        ["Account", [["Preferences", "/preferences"], ["Profile", "/profile"]]],
      ]
    : [
        ["Get started", [["Log in", "/login"], ["Sign up", "/signup"], ["Forgot password", "/forgot"]]],
      ];
  return (
    <footer className="relative overflow-hidden border-t border-line bg-ink-900">
      <div className="relative z-10 mx-auto grid max-w-6xl gap-8 px-6 pb-4 pt-12 sm:grid-cols-2 md:grid-cols-[2fr_1fr_1fr_1fr]">
        <div>
          <Logo to={loggedIn ? "/dashboard" : "/"} />
          <p className="mt-3 max-w-xs text-xs text-zinc-500">© 2026 TripPlanner. A DSA semester project. Routes are a guide only; always follow local traffic rules.</p>
        </div>
        {cols.map(([title, links]) => (
          <div key={title}>
            <p className="text-xs font-semibold text-zinc-200">{title}</p>
            <ul className="mt-3 space-y-2 text-xs text-zinc-500">
              {links.map(([label, to]) => (
                <li key={to}>
                  <Link to={to} className="hover:text-zinc-200">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div>
          <p className="text-xs font-semibold text-zinc-200">Data sources</p>
          <ul className="mt-3 space-y-2 text-xs text-zinc-500">
            {SOURCES.map(([label, href]) => (
              <li key={href}>
                <a href={href} target="_blank" rel="noreferrer" className="hover:text-zinc-200">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p aria-hidden="true" className="pointer-events-none select-none overflow-hidden whitespace-nowrap text-center text-[15vw] font-bold leading-[0.8] tracking-tighter text-white/[0.035]">
        TripPlanner
      </p>
    </footer>
  );
}

// Frame for logged-in pages: header + sidebar + footer.
export function AppShell({ children }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [closeMenu] = useState(() => () => setMenuOpen(false)); // stable function
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only z-50 rounded bg-accent px-3 py-2 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to content
      </a>
      <Header onMenu={() => setMenuOpen((o) => !o)} menuOpen={menuOpen} />
      <div className="flex flex-1">
        <Sidebar open={menuOpen} onClose={closeMenu} />
        <main id="main" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
      <Footer loggedIn />
    </div>
  );
}

// Frame for public pages (home, auth, 404).
export function PublicShell({ children }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 flex h-16 items-center border-b border-line bg-ink-950/80 px-4 backdrop-blur-xl md:px-6">
        <Logo />
        <nav className="ml-auto flex items-center gap-2 text-sm">
          <ThemeToggle />
          <Link to="/login" className="rounded-full px-3.5 py-2 text-zinc-300 hover:bg-white/5 hover:text-white">
            Log in
          </Link>
          <Link to="/signup" className="rounded-full bg-white px-4 py-2 font-medium text-ink-950 hover:bg-zinc-200">
            Sign up
          </Link>
        </nav>
      </header>
      <main id="main" className="flex flex-1 flex-col">
        {children}
      </main>
      <Footer />
    </div>
  );
}
