import React from "react";
import { EPA_AQI_CATEGORIES } from "../utils/aqi";

export function Card({ children, className = "", ...props }) {
  return (
    <div className={`border border-gray-300 bg-white p-4 ${className}`} {...props}>
      {children}
    </div>
  );
}

export function SectionLabel({ children }) {
  return (
    <p className="text-xs font-mono font-bold text-brand-header uppercase tracking-widest mb-1">
      {children}
    </p>
  );
}

export function PageHeading({ title, breadcrumb, action }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-3 border-b-2 border-brand-header/20 pb-4">
      <div className="min-w-0">
        <p className="mb-1 truncate text-xs font-mono text-black">{breadcrumb}</p>
        <h2 className="text-lg font-heading font-semibold text-brand-header">{title}</h2>
      </div>
      {action}
    </div>
  );
}

export function PageGuideButton({ onClick }) {
  if (!onClick) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-[36px] flex-shrink-0 items-center gap-2 rounded-full border border-brand-secondary bg-brand-secondary px-3 text-xs font-medium text-white hover:bg-brand-header focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-brand-secondary"
    >
      <span className="flex h-5 w-5 items-center justify-center rounded-full border border-white/80 font-bold" aria-hidden="true">
        ?
      </span>
      <span>Page Guide</span>
    </button>
  );
}

export function Field({ label, hint, children }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="block text-xs text-brand-header font-medium">{label}</label>
      {children}
      {hint && <span className="text-xs text-black font-mono">{hint}</span>}
    </div>
  );
}

export function PrimaryButton({ onClick, children, className = "", disabled = false }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`bg-brand-cta border border-brand-cta btn-is-primary text-black text-sm px-5 min-h-[44px] font-semibold hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed ${className}`}
    >
      {children}
    </button>
  );
}

export function SecondaryButton({ onClick, children, className = "" }) {
  return (
    <button
      onClick={onClick}
      className={`bg-brand-secondary border border-brand-secondary text-white text-sm px-4 min-h-[44px] font-medium hover:opacity-90 transition-opacity ${className}`}
    >
      {children}
    </button>
  );
}

export function StatusNotice({ type, message, onDismiss }) {
  return (
    <div
      className={`flex items-start justify-between gap-3 border-l-4 px-4 py-3 mb-4 text-sm ${
        type === "success"
          ? "border-l-brand-cta bg-brand-cta/10 text-black"
          : "border-l-brand-secondary bg-brand-secondary/10 text-brand-header"
      }`}
      role="status"
    >
      <span>{type === "success" ? "✓ " : "ℹ "}{message}</span>
      {onDismiss && (
        <button
          onClick={onDismiss}
          className="text-xs text-black hover:text-black flex-shrink-0 min-h-[24px] min-w-[24px] flex items-center justify-center"
          aria-label="Dismiss notice"
        >
          ✕
        </button>
      )}
    </div>
  );
}

const STATUS_BADGE_COLOURS = Object.fromEntries(
  EPA_AQI_CATEGORIES.map(({ label, bg, text, weight }) => [label, { bg, text, weight }]),
);

export function StatusBadge({ status }) {
  const c = STATUS_BADGE_COLOURS[status] ?? { bg: "#e5e7eb", text: "#000000", weight: "font-normal" };
  return (
    <span
      className={`inline-block px-4 py-1 text-sm font-mono ${c.weight}`}
      style={{ backgroundColor: c.bg, color: c.text }}
    >
      {status}
    </span>
  );
}

export function AQIScaleReference() {
  return (
    <div className="mb-3">
      <p className="text-xs font-mono font-bold text-brand-header uppercase tracking-widest mb-1">
        US EPA Air Quality Index (AQI) — Reference
      </p>
      <div className="flex flex-col sm:flex-row gap-0.5">
        {EPA_AQI_CATEGORIES.map((band) => (
          <div
            key={band.label}
            className="flex-1 px-2 py-2 text-center"
            style={{ backgroundColor: band.bg }}
          >
            <div className={`text-xs ${band.weight}`} style={{ color: band.text }}>
              {band.label}
            </div>
            <div className="text-xs font-mono mt-0.5" style={{ color: band.text, opacity: 0.75 }}>
              {band.range}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
