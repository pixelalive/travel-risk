// Small shared building blocks (Tailwind classes only).
import { createElement, useId } from "react";
import { categoryIcon } from "../lib/trip.js";

// Lucide icon for a place type (restaurant, park, ...).
export function CategoryIcon({ kind, className = "size-4" }) {
  return createElement(categoryIcon(kind), { className, "aria-hidden": true, strokeWidth: 1.8 });
}

export function Field({ label, hint, ...props }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-zinc-300">
        {label}
      </label>
      <input
        id={id}
        className="block w-full rounded-lg border border-line bg-white/[0.03] px-3 py-2.5 text-sm text-white placeholder:text-zinc-600 outline-none transition focus:border-accent/70 focus:bg-white/[0.05] focus:ring-4 focus:ring-accent/15"
        {...props}
      />
      {hint && <p className="text-xs text-zinc-500">{hint}</p>}
    </div>
  );
}

export function Button({ variant = "primary", busy = false, className = "", children, ...props }) {
  const styles = {
    primary:
      "bg-accent text-on-accent shadow-[0_0_0_1px_rgba(255,255,255,0.08)_inset,0_8px_30px_-8px_rgb(var(--glow)/0.7)] hover:bg-accent-hover",
    ghost: "border border-line bg-white/[0.03] text-zinc-200 hover:bg-white/[0.07]",
  };
  return (
    <button
      disabled={busy || props.disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-accent-soft disabled:cursor-not-allowed disabled:opacity-60 ${styles[variant]} ${className}`}
      {...props}
    >
      {busy && <span className="size-4 animate-spin rounded-full border-2 border-current/30 border-t-current" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function Alert({ kind = "error", children }) {
  if (!children) return null;
  const styles = {
    error: "border-red-500/30 bg-red-500/10 text-red-200",
    info: "border-accent/30 bg-accent/10 text-emerald-100",
    success: "border-emerald-500/30 bg-emerald-500/10 text-emerald-200",
  };
  return (
    <div role={kind === "error" ? "alert" : "status"} className={`rounded-lg border px-3 py-2 text-sm ${styles[kind]}`}>
      {children}
    </div>
  );
}
