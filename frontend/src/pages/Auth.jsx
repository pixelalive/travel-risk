// Log in, sign up, verify email and forgot password pages.
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { Alert, AuthLayout, Field } from "../components/ui";

export function Signup() {
  const nav = useNavigate();
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      await api("/register", "POST", f);
      nav(`/verify?email=${encodeURIComponent(f.email)}`);
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="It takes less than a minute."
      footer={<>Already have an account? <Link to="/login">Log in</Link></>}
    >
      <form onSubmit={submit}>
        <Alert>{err}</Alert>
        <Field label="Full name" value={f.name} onChange={set("name")} placeholder="Your name" autoComplete="name" required />
        <Field label="Email" type="email" value={f.email} onChange={set("email")} placeholder="you@example.com" autoComplete="email" required />
        <Field
          label="Password"
          type="password"
          value={f.password}
          onChange={set("password")}
          placeholder="At least 8 characters"
          minLength={8}
          autoComplete="new-password"
          required
        />
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? "Creating account..." : "Sign up"}
        </button>
      </form>
    </AuthLayout>
  );
}

export function Verify() {
  const nav = useNavigate();
  const { signIn } = useAuth();
  const [params] = useSearchParams();
  const email = params.get("email") || "";
  const [otp, setOtp] = useState("");
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  // A code was just sent when we arrive here, and the server allows one per 60 s.
  const [cooldown, setCooldown] = useState(60);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setInfo("");
    setBusy(true);
    try {
      const d = await api("/verify-otp", "POST", { email, otp: otp.trim() });
      await signIn(d.token);
      nav("/dashboard");
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setErr("");
    setInfo("");
    try {
      await api("/resend-otp", "POST", { email });
      setInfo("A new code has been sent. Check your inbox and spam folder.");
      setOtp("");
      setCooldown(60);
    } catch (x) {
      setErr(x.message);
    }
  };

  return (
    <AuthLayout
      title="Verify your email"
      subtitle={`Enter the 6-digit code we sent to ${email || "your email"}. It expires in 10 minutes.`}
      footer={
        <>
          Didn't get it?{" "}
          {cooldown > 0 ? (
            <span>Resend in {cooldown}s</span>
          ) : (
            <button type="button" className="link-btn" onClick={resend}>Resend code</button>
          )}
        </>
      }
    >
      <form onSubmit={submit}>
        <Alert>{err}</Alert>
        <Alert type="ok">{info}</Alert>
        <label className="field">
          <span>Verification code</span>
          <input
            className="otp-input"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
            maxLength={6}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="000000"
            required
          />
        </label>
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? "Verifying..." : "Verify and continue"}
        </button>
      </form>
    </AuthLayout>
  );
}

export function Login() {
  const nav = useNavigate();
  const { signIn } = useAuth();
  const [f, setF] = useState({ email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const d = await api("/login", "POST", f);
      await signIn(d.token);
      nav("/dashboard");
    } catch (x) {
      if (x.message.startsWith("Email not verified")) {
        nav(`/verify?email=${encodeURIComponent(f.email)}`);
      } else {
        setErr(x.message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Log in to plan your next trip."
      footer={<>New here? <Link to="/signup">Create an account</Link></>}
    >
      <form onSubmit={submit}>
        <Alert>{err}</Alert>
        <Field label="Email" type="email" value={f.email} onChange={set("email")} placeholder="you@example.com" autoComplete="email" required />
        <Field label="Password" type="password" value={f.password} onChange={set("password")} placeholder="Your password" autoComplete="current-password" required />
        <div className="form-row-end">
          <Link to="/forgot" className="small">Forgot password?</Link>
        </div>
        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? "Logging in..." : "Log in"}
        </button>
      </form>
    </AuthLayout>
  );
}

export function ForgotPassword() {
  const nav = useNavigate();
  const { signIn } = useAuth();
  const [step, setStep] = useState(1);
  const [f, setF] = useState({ email: "", otp: "", new_password: "" });
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const sendCode = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const d = await api("/forgot-password", "POST", { email: f.email });
      setInfo(d.message);
      setStep(2);
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  };

  const reset = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const d = await api("/reset-password", "POST", f);
      await signIn(d.token);
      nav("/dashboard");
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Reset your password"
      subtitle={step === 1 ? "We'll email you a 6-digit code." : "Enter the code and choose a new password."}
      footer={<>Remembered it? <Link to="/login">Log in</Link></>}
    >
      <ol className="steps" aria-label="Progress">
        <li className={step >= 1 ? "on" : ""}>Email</li>
        <li className={step >= 2 ? "on" : ""}>New password</li>
      </ol>
      <Alert>{err}</Alert>
      {step === 2 && <Alert type="ok">{info}</Alert>}
      {step === 1 ? (
        <form onSubmit={sendCode}>
          <Field label="Email" type="email" value={f.email} onChange={set("email")} placeholder="you@example.com" autoComplete="email" required />
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Sending..." : "Send code"}</button>
        </form>
      ) : (
        <form onSubmit={reset}>
          <label className="field">
            <span>Code</span>
            <input
              className="otp-input"
              inputMode="numeric"
              maxLength={6}
              value={f.otp}
              onChange={(e) => setF({ ...f, otp: e.target.value.replace(/\D/g, "") })}
              autoComplete="one-time-code"
              placeholder="000000"
              required
            />
          </label>
          <Field label="New password" type="password" value={f.new_password} onChange={set("new_password")} placeholder="At least 8 characters" minLength={8} autoComplete="new-password" required />
          <div className="stack">
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Saving..." : "Set new password"}</button>
            <button type="button" className="btn btn-ghost btn-block" onClick={() => { setStep(1); setInfo(""); setErr(""); }}>
              Use a different email / resend
            </button>
          </div>
        </form>
      )}
    </AuthLayout>
  );
}
