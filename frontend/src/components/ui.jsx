// Small reusable building blocks.
import { lazy, Suspense, useRef } from "react";

const Scene3D = lazy(() => import("./Scene3D"));

export function Loading({ text = "Loading..." }) {
  return (
    <div className="center-msg">
      <span className="spinner" aria-hidden="true" /> {text}
    </div>
  );
}

export function Alert({ type = "error", children }) {
  if (!children) return null;
  return <div className={`alert alert-${type}`} role={type === "error" ? "alert" : "status"}>{children}</div>;
}

export function Field({ label, hint, ...props }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input {...props} />
      {hint && <small className="muted">{hint}</small>}
    </label>
  );
}

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {children && <div className="page-head-actions">{children}</div>}
    </div>
  );
}

// The 3D scene is loaded only on pages that show it (its code is a separate download).
export function Scene({ variant = "hero", className = "" }) {
  return (
    <div className={`scene ${className}`} aria-hidden="true">
      <Suspense fallback={<div className="scene-fallback" />}>
        <Scene3D variant={variant} />
      </Suspense>
    </div>
  );
}

const canTilt = () =>
  window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// A card that tilts in 3D toward the mouse (only on devices with a mouse).
export function TiltCard({ as: Tag = "div", className = "", max = 8, children, ...rest }) {
  const ref = useRef(null);
  const onMove = (e) => {
    const el = ref.current;
    if (!el || !canTilt()) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty("--rx", `${(-y * max).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${(x * max).toFixed(2)}deg`);
    el.style.setProperty("--gx", `${((x + 0.5) * 100).toFixed(1)}%`);
    el.style.setProperty("--gy", `${((y + 0.5) * 100).toFixed(1)}%`);
  };
  const onLeave = () => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
  };
  return (
    <Tag ref={ref} className={`tilt ${className}`} onPointerMove={onMove} onPointerLeave={onLeave} {...rest}>
      {children}
    </Tag>
  );
}

// Centered card used by log in / sign up / verify / forgot password, with the 3D scene beside it.
export function AuthLayout({ title, subtitle, footer, children }) {
  return (
    <div className="auth-wrap">
      <div className="auth-art">
        <Scene variant="auth" />
        <div className="auth-art-text">
          <h2>Breathe easier on every trip.</h2>
          <p>Routes that weigh air quality, weather and live hazard reports, not just distance.</p>
        </div>
      </div>
      <div className="auth-panel">
        <TiltCard className="card glass auth-card" max={4}>
          <h1 className="auth-title">{title}</h1>
          <p className="muted auth-sub">{subtitle}</p>
          {children}
          <div className="auth-footer">{footer}</div>
        </TiltCard>
      </div>
    </div>
  );
}

export function Attribution({ osm = false }) {
  return (
    <p className="source">
      Weather and air quality: <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>
      {" · "}
      <a href="https://atmosphere.copernicus.eu/" target="_blank" rel="noreferrer">CAMS (Copernicus)</a>
      {osm && (
        <>
          {" · Roads: © "}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors
        </>
      )}
    </p>
  );
}
