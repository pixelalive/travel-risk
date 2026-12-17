// Profile: who you are, what you've done in TripPlanner, and account settings
// (change name, change password, log out everywhere, delete account).
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BadgeCheck, Bookmark, Heart, MapPin, Route, TriangleAlert } from "lucide-react";
import { Alert, Button, CategoryIcon, Field } from "../components/ui.jsx";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { FALLBACK_CATEGORIES, ROUTE_KINDS } from "../lib/trip.js";

const PASSWORD_MIN = 8;
const labelOf = (key) => FALLBACK_CATEGORIES.find((c) => c.key === key)?.label ?? key;

export default function Profile() {
  const { user, updateUser, signIn, signOut, forgetSession } = useAuth();
  const navigate = useNavigate();
  const [p, setP] = useState(null);
  const [loadErr, setLoadErr] = useState("");

  useEffect(() => {
    api("/profile")
      .then(setP)
      .catch((e) => setLoadErr(e.message));
  }, []);

  const initials = (user?.name ?? "?")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
  const since = p?.member_since ? new Date(p.member_since * 1000).toLocaleDateString(undefined, { month: "long", year: "numeric" }) : null;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <p className="text-xs font-medium uppercase tracking-[0.25em] text-accent-soft">Profile</p>

      {/* Identity card */}
      <section className="relative mt-3 overflow-hidden rounded-3xl border border-line bg-ink-900/80 p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-accent/25 blur-[90px]" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.06)_1px,transparent_1px)] [background-size:18px_18px] [mask-image:linear-gradient(to_left,black,transparent_70%)]" />
        <div className="relative flex flex-wrap items-center gap-5">
          <div className="relative">
            <div className="absolute -inset-1 animate-[spin_8s_linear_infinite] rounded-full bg-[conic-gradient(from_0deg,#34d399,#fde68a,#10b981,#a3e635,#34d399)] opacity-80 blur-[2px]" />
            <div className="relative grid size-20 place-items-center rounded-full bg-ink-900 text-2xl font-semibold text-white">{initials}</div>
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-3xl font-semibold tracking-tight text-white">{user?.name}</h1>
            <p className="truncate text-sm text-zinc-400">{user?.email}</p>
            <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
              <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-emerald-300"><BadgeCheck className="-mt-0.5 mr-1 inline size-3.5" aria-hidden="true" />Email verified</span>
              {since && <span className="rounded-full border border-line px-2 py-0.5 text-zinc-400">Member since {since}</span>}
              <span className="rounded-full border border-line px-2 py-0.5 text-zinc-400"><MapPin className="-mt-0.5 mr-1 inline size-3.5" aria-hidden="true" />Lahore, Pakistan</span>
            </div>
          </div>
        </div>
      </section>

      {loadErr && (
        <div className="mt-4">
          <Alert>{loadErr}</Alert>
        </div>
      )}

      {/* Stats */}
      <section className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Your stats">
        <Stat icon={Bookmark} value={p?.saved_routes} label="saved routes" to="/saved" />
        <Stat icon={Route} value={p ? `${p.saved_km} km` : null} label="of trips saved" to="/saved" />
        <Stat icon={TriangleAlert} value={p?.active_hazards} label="active hazard reports" to="/hazards" />
        <Stat icon={Heart} value={p?.favourite_places.length} label="favourite place types" to="/preferences" />
      </section>

      {p && (
        <section className="mt-3 grid gap-3 md:grid-cols-2">
          <div className="rounded-2xl border border-line bg-ink-900/60 p-5">
            <h2 className="text-sm font-medium text-white">Saved routes by type</h2>
            <TypeBars counts={p.saved_by_type} />
          </div>
          <div className="rounded-2xl border border-line bg-ink-900/60 p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-medium text-white">Places you like</h2>
              <Link to="/preferences" className="text-xs text-accent-soft hover:text-white">
                Edit
              </Link>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {p.favourite_places.length === 0 ? (
                <p className="text-xs text-zinc-500">None chosen: the recommended route is the same as the shortest.</p>
              ) : (
                p.favourite_places.map((k) => (
                  <span key={k} className="rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-xs text-emerald-100">
                    <CategoryIcon kind={k} className="-mt-0.5 mr-1 inline size-3.5" />
                    {labelOf(k)}
                  </span>
                ))
              )}
            </div>
          </div>
        </section>
      )}

      {/* Settings */}
      <h2 className="mt-10 text-xs font-medium uppercase tracking-[0.2em] text-zinc-500">Account settings</h2>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <NameForm user={user} onSaved={updateUser} />
        <PasswordForm email={user?.email} onChanged={signIn} />
      </div>

      <section className="mt-4 rounded-2xl border border-line bg-ink-900/60 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-medium text-white">Log out everywhere</h3>
            <p className="text-xs text-zinc-500">Ends your session on every device, including this one.</p>
          </div>
          <Button
            variant="ghost"
            onClick={async () => {
              await signOut();
              navigate("/login");
            }}
          >
            Log out of all devices
          </Button>
        </div>
      </section>

      <DeleteAccount
        onDeleted={() => {
          forgetSession();
          navigate("/", { replace: true });
        }}
      />
    </div>
  );
}

function Stat({ icon: StatIcon, value, label, to }) {
  return (
    <Link to={to} className="group rounded-2xl border border-line bg-white/[0.02] p-4 transition hover:-translate-y-0.5 hover:border-white/20 hover:bg-white/[0.05]">
      <span className="grid size-10 place-items-center rounded-xl bg-accent/10 text-accent-soft transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6">
        <StatIcon className="size-5" aria-hidden="true" />
      </span>
      {value == null ? <span className="mt-2 block h-7 w-16 animate-pulse rounded bg-white/[0.06]" /> : <p className="mt-2 text-2xl font-semibold text-white">{value}</p>}
      <p className="text-xs text-zinc-500">{label}</p>
    </Link>
  );
}

function TypeBars({ counts }) {
  const max = Math.max(1, ...Object.values(counts));
  return (
    <div className="mt-4 space-y-3">
      {Object.entries(ROUTE_KINDS).map(([k, v]) => (
        <div key={k}>
          <div className="flex justify-between text-xs">
            <span className="text-zinc-300">{v.label}</span>
            <span className="text-zinc-500">{counts[k] ?? 0}</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/[0.06]">
            <div className="h-full rounded-full transition-all duration-700" style={{ width: `${((counts[k] ?? 0) / max) * 100}%`, background: v.color, boxShadow: `0 0 12px ${v.color}` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Card({ title, text, children, onSubmit }) {
  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-2xl border border-line bg-ink-900/60 p-5">
      <div>
        <h3 className="font-medium text-white">{title}</h3>
        <p className="text-xs text-zinc-500">{text}</p>
      </div>
      {children}
    </form>
  );
}

function NameForm({ user, onSaved }) {
  const [name, setName] = useState(user?.name ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ kind: "info", text: "" });
  const changed = name.trim() && name.trim() !== user?.name;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const u = await api("/profile", { method: "PUT", body: { name } });
      onSaved(u);
      setName(u.name);
      setMsg({ kind: "success", text: "Name updated." });
    } catch (err) {
      setMsg({ kind: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Your name" text="Shown in the header and in your emails." onSubmit={submit}>
      <Field label="Name" maxLength={80} autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} />
      <Field label="Email" value={user?.email ?? ""} disabled hint="Your email can't be changed." />
      <Button type="submit" busy={busy} disabled={!changed}>
        Save name
      </Button>
      <Alert kind={msg.kind}>{msg.text}</Alert>
    </Card>
  );
}

function PasswordForm({ email, onChanged }) {
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ kind: "info", text: "" });
  const mismatch = f.again && f.next !== f.again;
  const short = f.next && f.next.length < PASSWORD_MIN;

  const submit = async (e) => {
    e.preventDefault();
    if (f.next !== f.again) return setMsg({ kind: "error", text: "The new passwords don't match." });
    setBusy(true);
    try {
      const r = await api("/change-password", { method: "POST", body: { current_password: f.current, new_password: f.next } });
      await onChanged(r.token); // keep this device logged in with the new token
      setF({ current: "", next: "", again: "" });
      setMsg({ kind: "success", text: "Password changed. Other devices have been logged out." });
    } catch (err) {
      setMsg({ kind: "error", text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Change password" text="You'll stay logged in here; other devices are logged out." onSubmit={submit}>
      {/* hidden username helps password managers save the right account */}
      <input type="email" name="username" autoComplete="username" value={email ?? ""} readOnly hidden />
      <Field label="Current password" type="password" autoComplete="current-password" required value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} />
      <Field
        label="New password"
        type="password"
        autoComplete="new-password"
        required
        value={f.next}
        onChange={(e) => setF({ ...f, next: e.target.value })}
        hint={short ? `At least ${PASSWORD_MIN} characters.` : undefined}
      />
      <Field
        label="Repeat new password"
        type="password"
        autoComplete="new-password"
        required
        value={f.again}
        onChange={(e) => setF({ ...f, again: e.target.value })}
        hint={mismatch ? "Doesn't match yet." : undefined}
      />
      <Button type="submit" busy={busy} disabled={!f.current || !f.next || short || mismatch}>
        Change password
      </Button>
      <Alert kind={msg.kind}>{msg.text}</Alert>
    </Card>
  );
}

function DeleteAccount({ onDeleted }) {
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api("/account", { method: "DELETE", body: { password: pw } });
      onDeleted();
    } catch (e2) {
      setErr(e2.message);
      setBusy(false);
    }
  };

  return (
    <section className="mt-4 rounded-2xl border border-red-500/25 bg-red-500/[0.04] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-medium text-red-200">Delete account</h3>
          <p className="text-xs text-zinc-500">Permanently removes your account, saved routes, hazard reports and preferences. This can't be undone.</p>
        </div>
        {!open && (
          <button type="button" onClick={() => setOpen(true)} className="rounded-lg border border-red-500/40 px-4 py-2 text-sm text-red-200 hover:bg-red-500/10">
            Delete my account
          </button>
        )}
      </div>
      {open && (
        <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Your password" type="password" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} />
          <Field label='Type "DELETE" to confirm' required value={word} onChange={(e) => setWord(e.target.value)} />
          <div className="flex gap-2 sm:col-span-2">
            <Button variant="ghost" type="button" onClick={() => (setOpen(false), setPw(""), setWord(""), setErr(""))}>
              Cancel
            </Button>
            <button
              type="submit"
              disabled={busy || !pw || word !== "DELETE"}
              className="rounded-lg bg-red-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? "Deleting…" : "Delete forever"}
            </button>
          </div>
          {err && (
            <div className="sm:col-span-2">
              <Alert>{err}</Alert>
            </div>
          )}
        </form>
      )}
    </section>
  );
}
