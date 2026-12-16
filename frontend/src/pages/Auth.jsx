// Log in, sign up, verify email code, forgot password. All use the existing backend endpoints.
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { PublicShell } from "../components/Layout.jsx";
import { Alert, Button, Field } from "../components/ui.jsx";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";

function AuthCard({ title, subtitle, children, footer }) {
  return (
    <PublicShell>
      <div className="bg-dots relative flex flex-1 items-center justify-center px-4 py-16">
        <div className="pointer-events-none absolute left-1/2 top-1/3 size-[480px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/20 blur-[120px]" />
        <div className="relative w-full max-w-sm rounded-2xl border border-line bg-ink-900/80 p-7 shadow-2xl shadow-black/50 backdrop-blur-xl">
          <h1 className="text-xl font-semibold text-white">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-zinc-400">{subtitle}</p>}
          <div className="mt-6">{children}</div>
          {footer && <p className="mt-6 text-center text-sm text-zinc-500">{footer}</p>}
        </div>
      </div>
    </PublicShell>
  );
}

const linkCls = "font-medium text-accent-soft hover:text-white";

export function Login() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const from = useLocation().state?.from || "/dashboard";
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [unverified, setUnverified] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setUnverified(false);
    try {
      const { token } = await api("/login", { method: "POST", body: form });
      await signIn(token);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err.message);
      setUnverified(err.status === 403);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard
      title="Welcome back"
      subtitle="Log in to plan your next trip around Lahore."
      footer={
        <>
          New here? <Link to="/signup" className={linkCls}>Create an account</Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <Field label="Password" type="password" autoComplete="current-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        <div className="flex justify-end">
          <Link to="/forgot" className="text-xs text-zinc-400 hover:text-white">
            Forgot password?
          </Link>
        </div>
        <Alert>
          {error}
          {unverified && (
            <>
              {" "}
              <Link to={`/verify?email=${encodeURIComponent(form.email)}`} className="underline">
                Enter your code
              </Link>
            </>
          )}
        </Alert>
        <Button type="submit" busy={busy} className="w-full">
          Log in
        </Button>
      </form>
    </AuthCard>
  );
}

export function Signup() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/register", { method: "POST", body: form });
      navigate(`/verify?email=${encodeURIComponent(form.email)}`, { state: { justSent: true } });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard
      title="Create your account"
      subtitle="We'll email you a 6-digit code to confirm it's you."
      footer={
        <>
          Already have an account? <Link to="/login" className={linkCls}>Log in</Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name" autoComplete="name" required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Field label="Email" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <Field
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          hint="At least 8 characters."
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
        />
        <Alert>{error}</Alert>
        <Button type="submit" busy={busy} className="w-full">
          Sign up
        </Button>
      </form>
    </AuthCard>
  );
}

// 60-second countdown so people don't spam "resend" (the backend enforces it too).
function useCountdown(start) {
  const [left, setLeft] = useState(start);
  useEffect(() => {
    if (left <= 0) return undefined;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return [left, setLeft];
}

export function Verify() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const justSent = useLocation().state?.justSent;
  const [email, setEmail] = useState(params.get("email") || "");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState(justSent ? "Code sent. Check your inbox (and Spam)." : "");
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useCountdown(justSent ? 60 : 0);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { token } = await api("/verify-otp", { method: "POST", body: { email, otp: otp.trim() } });
      await signIn(token);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setError("");
    try {
      const r = await api("/resend-otp", { method: "POST", body: { email } });
      setInfo(r.message);
      setLeft(60);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <AuthCard title="Check your email" subtitle="Enter the 6-digit code we sent you. It expires in 10 minutes.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field
          label="Code"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          maxLength={6}
          placeholder="123456"
          className="block w-full rounded-lg border border-line bg-white/[0.03] px-3 py-3 text-center font-mono text-2xl tracking-[0.5em] text-white outline-none focus:border-accent/70 focus:ring-4 focus:ring-accent/15"
          value={otp}
          onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
        />
        <Alert kind="info">{info}</Alert>
        <Alert>{error}</Alert>
        <Button type="submit" busy={busy} className="w-full">
          Verify and continue
        </Button>
        <Button type="button" variant="ghost" className="w-full" disabled={left > 0 || !email} onClick={resend}>
          {left > 0 ? `Resend code in ${left}s` : "Resend code"}
        </Button>
      </form>
    </AuthCard>
  );
}

export function Forgot() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ email: "", otp: "", new_password: "" });
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const sendCode = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api("/forgot-password", { method: "POST", body: { email: form.email } });
      setInfo(r.message);
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const reset = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { token } = await api("/reset-password", { method: "POST", body: { ...form, otp: form.otp.trim() } });
      await signIn(token);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard
      title="Reset your password"
      subtitle={step === 1 ? "We'll email you a code to set a new password." : "Enter the code and choose a new password."}
      footer={
        <Link to="/login" className={linkCls}>
          Back to log in
        </Link>
      }
    >
      {step === 1 ? (
        <form onSubmit={sendCode} className="space-y-4">
          <Field label="Email" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <Alert>{error}</Alert>
          <Button type="submit" busy={busy} className="w-full">
            Send code
          </Button>
        </form>
      ) : (
        <form onSubmit={reset} className="space-y-4">
          <Alert kind="info">{info}</Alert>
          <Field label="Code" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} value={form.otp} onChange={(e) => setForm({ ...form, otp: e.target.value.replace(/\D/g, "") })} />
          <Field
            label="New password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            hint="At least 8 characters. This logs you out on all other devices."
            value={form.new_password}
            onChange={(e) => setForm({ ...form, new_password: e.target.value })}
          />
          <Alert>{error}</Alert>
          <Button type="submit" busy={busy} className="w-full">
            Set new password
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
