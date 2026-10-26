// frontend/src/App.jsx
import React, { useState, useEffect } from "react";
import {
  D3HistoricalTimeline,
  D3MonthlyBarChart,
  D3RiskMatrixScatter,
  D3HourlyLineChart,
} from "./components/D3Charts";
import {
  fetchHistoricalAQI,
  fetchMonthlySummary,
  fetchPopulationDistribution,
  submitPredictionRequest,
  saveUserProfile,
  getUserProfile,
} from "./api/client";

const NAV_ITEMS = [
  { id: "air-quality", label: "Current Air Quality" },
  { id: "historical", label: "Historical" },
  { id: "forecast", label: "Tomorrow's Forecast" },
  { id: "profile", label: "Health Profile" },
  { id: "advisory", label: "My Advisory" },
];

// Malaysian DOE & EPA Harmonized Scale with WCAG AA verified text contrast
const API_SCALE = [
  { label: "Good", range: "0–50", bg: "#22c55e", text: "#000000", weight: "font-normal" },
  { label: "Moderate", range: "51–100", bg: "#eab308", text: "#000000", weight: "font-normal" },
  { label: "Unhealthy", range: "101–200", bg: "#f97316", text: "#000000", weight: "font-semibold" },
  { label: "Very Unhealthy", range: "201–300", bg: "#ef4444", text: "#000000", weight: "font-semibold" },
  { label: "Hazardous", range: ">300", bg: "#7f1d1d", text: "#ffffff", weight: "font-bold" },
];

const ONBOARDING_STEPS = [
  {
    step: 1,
    title: "Select your location and view current API",
    body: "Use the Current Air Quality page to choose your location and see the latest API reading. The API (Air Pollution Index) value shows how clean or polluted the air is at any given moment.",
    page: "Current Air Quality",
  },
  {
    step: 2,
    title: "Explore historical air-quality trends using filters",
    body: "The Historical page lets you apply date range and location filters to view past API data. Use the Daily, Monthly, or Yearly toggle to examine trends over time.",
    page: "Historical",
  },
  {
    step: 3,
    title: "Check tomorrow's predicted API",
    body: "The Tomorrow's Forecast page shows the predicted API for the next day based on historical patterns and weather data. Use this to plan your outdoor activities in advance.",
    page: "Tomorrow's Forecast",
  },
  {
    step: 4,
    title: "Complete your health profile to receive personalised advice",
    body: "Enter your age, medical condition, and planned activities on the Health Profile page. The system will use this information to generate personalised air-quality recommendations on the My Advisory page.",
    page: "Health Profile",
  },
];

// Sample Diurnal Readings (Kuala Lumpur 24h)
const LAST_24H_DATA = [
  { time: "00:00", api: 72 }, { time: "01:00", api: 68 }, { time: "02:00", api: 65 },
  { time: "03:00", api: 63 }, { time: "04:00", api: 61 }, { time: "05:00", api: 64 },
  { time: "06:00", api: 70 }, { time: "07:00", api: 78 }, { time: "08:00", api: 85 },
  { time: "09:00", api: 91 }, { time: "10:00", api: 95 }, { time: "11:00", api: 98 },
  { time: "12:00", api: 96 }, { time: "13:00", api: 93 }, { time: "14:00", api: 90 },
  { time: "15:00", api: 88 }, { time: "16:00", api: 86 }, { time: "17:00", api: 89 },
  { time: "18:00", api: 92 }, { time: "19:00", api: 90 }, { time: "20:00", api: 88 },
  { time: "21:00", api: 85 }, { time: "22:00", api: 82 }, { time: "23:00", api: 87 },
];

const FORECAST_HOURLY_DATA = [
  { time: "00:00", api: 95 }, { time: "01:00", api: 92 }, { time: "02:00", api: 89 },
  { time: "03:00", api: 86 }, { time: "04:00", api: 84 }, { time: "05:00", api: 86 },
  { time: "06:00", api: 91 }, { time: "07:00", api: 98 }, { time: "08:00", api: 105 },
  { time: "09:00", api: 110 }, { time: "10:00", api: 114 }, { time: "11:00", api: 117 },
  { time: "12:00", api: 118 }, { time: "13:00", api: 116 }, { time: "14:00", api: 113 },
  { time: "15:00", api: 110 }, { time: "16:00", api: 112 }, { time: "17:00", api: 115 },
  { time: "18:00", api: 113 }, { time: "19:00", api: 108 }, { time: "20:00", api: 104 },
  { time: "21:00", api: 100 }, { time: "22:00", api: 97 }, { time: "23:00", api: 95 },
];

// Pollutant Reference Context
const POLLUTANTS = [
  { label: "PM2.5", value: "24 µg/m³", name: "Fine Particles", note: "Safe: <25 µg/m³" },
  { label: "PM10", value: "38 µg/m³", name: "Coarse Particles", note: "Safe: <50 µg/m³" },
  { label: "O3", value: "61 ppb", name: "Ozone", note: "Safe: <70 ppb" },
  { label: "NO2", value: "18 ppb", name: "Nitrogen Dioxide", note: "Safe: <100 ppb" },
  { label: "CO", value: "0.4 ppm", name: "Carbon Monoxide", note: "Safe: <9 ppm" },
];

// ─── UI Primitives (Preserved Wireframe Design System) ─────────────────────────

function Card({ children, className = "" }) {
  return (
    <div className={`border border-gray-300 bg-white p-4 ${className}`}>
      {children}
    </div>
  );
}

function SectionLabel({ children }) {
  return (
    <p className="text-xs font-mono font-bold text-brand-header uppercase tracking-widest mb-1">
      {children}
    </p>
  );
}

function PageHeading({ title, breadcrumb }) {
  return (
    <div className="mb-5 border-b-2 border-brand-header/20 pb-4">
      <p className="text-xs font-mono text-black mb-1 truncate">{breadcrumb}</p>
      <h2 className="text-lg font-heading font-semibold text-brand-header">{title}</h2>
    </div>
  );
}

function Field({ label, hint, children }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="block text-xs text-brand-header font-medium">{label}</label>
      {children}
      {hint && <span className="text-xs text-black font-mono">{hint}</span>}
    </div>
  );
}

function PrimaryButton({ onClick, children, className = "", disabled = false }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`bg-brand-cta border border-brand-cta text-black text-sm px-5 min-h-[44px] font-semibold hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed ${className}`}
    >
      {children}
    </button>
  );
}

function SecondaryButton({ onClick, children, className = "" }) {
  return (
    <button
      onClick={onClick}
      className={`bg-brand-secondary border border-brand-secondary text-white text-sm px-4 min-h-[44px] font-medium hover:opacity-90 transition-opacity ${className}`}
    >
      {children}
    </button>
  );
}

function StatusNotice({ type, message, onDismiss }) {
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

const STATUS_BADGE_COLOURS = {
  Good: { bg: "#22c55e", text: "#000000", weight: "font-normal" },
  Moderate: { bg: "#eab308", text: "#000000", weight: "font-normal" },
  Unhealthy: { bg: "#f97316", text: "#000000", weight: "font-semibold" },
  "Unhealthy for Sensitive Groups": { bg: "#f97316", text: "#000000", weight: "font-semibold" },
  "Very Unhealthy": { bg: "#ef4444", text: "#000000", weight: "font-semibold" },
  Hazardous: { bg: "#7f1d1d", text: "#ffffff", weight: "font-bold" },
};

function StatusBadge({ status }) {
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

function APIScaleReference() {
  return (
    <div className="mb-3">
      <p className="text-xs font-mono font-bold text-brand-header uppercase tracking-widest mb-1">
        Malaysian DOE API Scale — Reference
      </p>
      <div className="flex flex-col sm:flex-row gap-0.5">
        {API_SCALE.map((band) => (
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

// ─── Onboarding Modal ─────────────────────────────────────────────────────────

function OnboardingModal({ onClose }) {
  const [step, setStep] = useState(0);
  const current = ONBOARDING_STEPS[step];
  const isFirst = step === 0;
  const isLast = step === ONBOARDING_STEPS.length - 1;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-gray-800 opacity-50" onClick={onClose} />
      <div className="relative z-10 bg-white border-2 border-brand-header w-full max-w-lg">
        <div className="flex items-center justify-between px-4 py-3 bg-brand-header">
          <span className="text-xs font-mono text-white/80 uppercase tracking-widest">
            Introduction — Step {current.step} of {ONBOARDING_STEPS.length}
          </span>
          <button
            onClick={onClose}
            className="text-xs text-white border border-white/40 px-3 min-h-[44px] min-w-[44px] flex items-center justify-center hover:bg-white/20"
            aria-label="Close introduction"
          >
            ✕ Close
          </button>
        </div>
        <div className="flex gap-1 px-4 pt-4">
          {ONBOARDING_STEPS.map((_, i) => (
            <div
              key={i}
              className={`h-1.5 flex-1 ${i === step ? "bg-brand-cta" : "bg-gray-200"}`}
            />
          ))}
        </div>
        <div className="px-4 py-5">
          <div className="flex items-start gap-3">
            <div className="flex-shrink-0 w-9 h-9 border-2 border-brand-header bg-brand-header/10 flex items-center justify-center text-base font-bold text-brand-header font-heading">
              {current.step}
            </div>
            <div>
              <h3 className="text-sm font-heading font-semibold text-brand-header mb-2">{current.title}</h3>
              <p className="text-sm text-black leading-relaxed">{current.body}</p>
              <p className="mt-3 text-xs font-mono text-black">
                Page: <span className="text-brand-secondary font-medium">{current.page}</span>
              </p>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between border-t border-gray-200 px-4 py-3 bg-gray-50 gap-2">
          <button onClick={onClose} className="text-xs text-black underline hover:text-black min-h-[44px] px-2">
            Skip Introduction
          </button>
          <div className="flex gap-2">
            <button
              onClick={() => setStep((s) => s - 1)}
              disabled={isFirst}
              className="border border-brand-secondary bg-white text-xs px-4 min-h-[44px] text-brand-secondary hover:bg-brand-secondary/10 disabled:opacity-30 disabled:cursor-not-allowed"
            >
              ← Back
            </button>
            {isLast ? (
              <button
                onClick={onClose}
                className="bg-brand-cta text-black text-xs font-semibold px-4 min-h-[44px] hover:opacity-90 border border-brand-cta"
              >
                Get Started
              </button>
            ) : (
              <button
                onClick={() => setStep((s) => s + 1)}
                className="bg-brand-cta text-black text-xs font-semibold px-4 min-h-[44px] hover:opacity-90 border border-brand-cta"
              >
                Next →
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Mobile Drawer Navigation ──────────────────────────────────────────────────

function MobileNav({ page, onNavigate, onBack, canGoBack, onOpenGuide, profileSaved }) {
  const [open, setOpen] = useState(false);
  const currentLabel = NAV_ITEMS.find((n) => n.id === page)?.label ?? "";

  const handleNav = (id) => {
    onNavigate(id);
    setOpen(false);
  };

  return (
    <>
      <div className="flex items-center justify-between px-4 py-2 bg-white border-b border-gray-200 md:hidden">
        <div className="flex items-center gap-2 min-w-0">
          {canGoBack && (
            <button
              onClick={onBack}
              className="border border-brand-secondary bg-white px-2 min-h-[44px] min-w-[44px] text-xs font-mono text-brand-secondary flex items-center justify-center flex-shrink-0 hover:bg-brand-secondary/10"
              aria-label="Go back"
            >
              ←
            </button>
          )}
          <span className="text-xs font-heading font-medium text-brand-header truncate">{currentLabel}</span>
        </div>
        <button
          onClick={() => setOpen((o) => !o)}
          className="bg-brand-header text-white px-3 min-h-[44px] text-xs font-mono flex items-center gap-1.5 flex-shrink-0"
          aria-label="Open navigation menu"
          aria-expanded={open}
        >
          <span className="flex flex-col gap-0.5" aria-hidden="true">
            <span className="block w-3.5 h-px bg-white" />
            <span className="block w-3.5 h-px bg-white" />
            <span className="block w-3.5 h-px bg-white" />
          </span>
          Menu
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-gray-800 opacity-40" onClick={() => setOpen(false)} />
          <div className="absolute top-0 left-0 h-full w-72 bg-white border-r-2 border-brand-header flex flex-col z-50">
            <div className="flex items-center justify-between px-4 py-3 bg-brand-header">
              <span className="text-xs font-mono text-white/80 uppercase tracking-widest">Navigation</span>
              <button
                onClick={() => setOpen(false)}
                className="text-xs text-white border border-white/40 px-3 min-h-[44px] min-w-[44px] flex items-center justify-center hover:bg-white/20"
                aria-label="Close menu"
              >
                ✕
              </button>
            </div>
            <nav className="flex flex-col flex-1 overflow-y-auto">
              {NAV_ITEMS.map((item, i) => (
                <button
                  key={item.id}
                  onClick={() => handleNav(item.id)}
                  className={`flex flex-col px-4 min-h-[52px] justify-center text-sm border-b border-gray-100 text-left transition-colors ${
                    page === item.id ? "bg-brand-header text-white font-medium" : "text-gray-800 hover:bg-brand-header/10"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className={`w-5 h-5 flex items-center justify-center border text-xs font-mono flex-shrink-0 ${
                        page === item.id ? "border-white/40 bg-white/20 text-white" : "border-gray-300 bg-gray-100 text-gray-500"
                      }`}
                    >
                      {i + 1}
                    </span>
                    {item.label}
                  </span>
                  {item.id === "advisory" && !profileSaved && (
                    <span className={`text-xs font-mono mt-0.5 pl-7 ${page === item.id ? "text-white/60" : "text-gray-400"}`}>
                      Complete profile first
                    </span>
                  )}
                </button>
              ))}
            </nav>
            <div className="px-4 py-4 border-t border-gray-200">
              <button
                onClick={() => { onOpenGuide(); setOpen(false); }}
                className="text-xs text-brand-secondary underline hover:text-brand-header min-h-[44px] flex items-center"
              >
                ? Help / Introduction
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ─── PAGE 1: Current Air Quality ──────────────────────────────────────────────

function CurrentAirQuality({ onNavigate, profileSaved }) {
  const handleAdvisory = () => onNavigate(profileSaved ? "advisory" : "profile");
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [location, setLocation] = useState("Kuala Lumpur");

  // Representative criteria pollutant readings by location
  const locData = {
    "Kuala Lumpur": { api: 87, status: "Moderate", pm25: "24 µg/m³", pm10: "38 µg/m³", o3: "61 ppb", no2: "18 ppb", co: "0.4 ppm" },
    "Petaling Jaya": { api: 95, status: "Moderate", pm25: "29 µg/m³", pm10: "45 µg/m³", o3: "68 ppb", no2: "22 ppb", co: "0.5 ppm" },
    "Shah Alam": { api: 112, status: "Unhealthy", pm25: "36 µg/m³", pm10: "54 µg/m³", o3: "74 ppb", no2: "25 ppb", co: "0.6 ppm" },
  };

  const current = locData[location] || locData["Kuala Lumpur"];

  return (
    <div>
      <PageHeading title="Current Air Quality" breadcrumb="Home / Current Air Quality" />
      <APIScaleReference />

      {/* Location + Update */}
      <Card className="mb-3">
        <SectionLabel>Location</SectionLabel>
        <div className="flex flex-col gap-3 mt-2 md:flex-row md:items-end">
          <Field label="Select Location">
            <select
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="border border-gray-400 text-sm px-3 bg-white w-full md:w-48 min-h-[44px]"
            >
              <option>Kuala Lumpur</option>
              <option>Petaling Jaya</option>
              <option>Shah Alam</option>
            </select>
          </Field>
          <PrimaryButton className="w-full md:w-auto">Update</PrimaryButton>
        </div>
      </Card>

      {/* Current API Value — 1fr 2fr wireframe grid */}
      <div className="flex flex-col md:grid md:gap-4 md:mb-4 gap-3 mb-3" style={{ gridTemplateColumns: "1fr 2fr" }}>
        <Card className="flex flex-col items-center justify-center text-center py-6">
          <SectionLabel>Current API Value</SectionLabel>
          <div className="text-6xl font-bold text-black my-2">{current.api}</div>
          <StatusBadge status={current.status} />
          <p className="text-xs text-brand-header mt-2">{location} · Updated just now</p>
        </Card>

        <Card>
          <SectionLabel>Health Risk Summary</SectionLabel>
          <p className="text-sm text-black mb-4 leading-relaxed">
            Air quality is at a moderate level. Most people can carry out normal activities. Those
            with existing respiratory or heart conditions should take care during prolonged outdoor
            exertion.
          </p>
          <SectionLabel>Pollutant Breakdown</SectionLabel>
          <div className="grid grid-cols-3 md:grid-cols-5 gap-2 mt-1">
            {[
              { label: "PM2.5", value: current.pm25, name: "Fine Particles", note: "Safe: <25 µg/m³" },
              { label: "PM10", value: current.pm10, name: "Coarse Particles", note: "Safe: <50 µg/m³" },
              { label: "O3", value: current.o3, name: "Ozone", note: "Safe: <70 ppb" },
              { label: "NO2", value: current.no2, name: "Nitrogen Dioxide", note: "Safe: <100 ppb" },
              { label: "CO", value: current.co, name: "Carbon Monoxide", note: "Safe: <9 ppm" },
            ].map((p) => (
              <div key={p.label} className="border border-gray-300 bg-gray-50 p-2 text-center">
                <div className="text-xs font-mono text-black">{p.label}</div>
                <div className="text-xs font-semibold text-black mt-1">{p.value}</div>
              </div>
            ))}
          </div>

          {/* Collapsible Glossary */}
          <div className="mt-2">
            <button
              onClick={() => setGlossaryOpen((o) => !o)}
              className="text-xs text-brand-header underline hover:opacity-70 min-h-[36px] flex items-center gap-1"
              aria-expanded={glossaryOpen}
            >
              {glossaryOpen ? "▾" : "▸"} What do these pollutants mean?
            </button>
            {glossaryOpen && (
              <div className="mt-2 border border-dashed border-gray-300 bg-gray-50 p-3">
                <table className="w-full text-xs text-black border-collapse">
                  <thead>
                    <tr className="border-b border-gray-300">
                      <th className="text-left font-mono font-bold text-brand-header pb-1 pr-3">Code</th>
                      <th className="text-left font-mono font-bold text-brand-header pb-1 pr-3">Full Name</th>
                      <th className="text-left font-mono font-bold text-brand-header pb-1">Safe Threshold</th>
                    </tr>
                  </thead>
                  <tbody>
                    {POLLUTANTS.map((p) => (
                      <tr key={p.label} className="border-b border-gray-200 last:border-0">
                        <td className="py-1 pr-3 font-mono font-semibold text-black">{p.label}</td>
                        <td className="py-1 pr-3 text-black">{p.name}</td>
                        <td className="py-1 text-black">{p.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-black font-mono">
                  Thresholds based on WHO Air Quality Guidelines (indicative only).
                </p>
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Pure D3 24-Hour Diurnal Chart */}
      <Card className="mb-3">
        <SectionLabel>API – Last 24 Hours</SectionLabel>
        <div style={{ width: "100%", height: 200 }}>
          <D3HourlyLineChart data={LAST_24H_DATA} height={200} domain={[0, 150]} />
        </div>
      </Card>

      <Card className="bg-gray-50">
        <SectionLabel>Quick Recommendation</SectionLabel>
        <p className="text-sm text-black mb-3">
          Air quality is moderate. Most people can continue normal outdoor activities. Individuals
          with respiratory or heart conditions should limit prolonged outdoor exertion.
        </p>
        <PrimaryButton onClick={handleAdvisory} className="w-full md:w-auto">
          {profileSaved ? "View My Advisory →" : "Set Up Health Profile for Personalised Advice →"}
        </PrimaryButton>
      </Card>
    </div>
  );
}

// ─── PAGE 2: Historical ───────────────────────────────────────────────────────

function Historical() {
  const [view, setView] = useState("monthly");
  const [location, setLocation] = useState("California");
  const [from, setFrom] = useState("2021-01-01");
  const [to, setTo] = useState("2023-12-31");

  const [dView, setDView] = useState(view);
  const [dLocation, setDLocation] = useState(location);
  const [dFrom, setDFrom] = useState(from);
  const [dTo, setDTo] = useState(to);

  const [historicalData, setHistoricalData] = useState([]);
  const [monthlyBarData, setMonthlyBarData] = useState([]);
  const [loading, setLoading] = useState(true);

  // Debounced filter application
  useEffect(() => {
    const t = setTimeout(() => {
      setDView(view);
      setDLocation(location);
      setDFrom(from);
      setDTo(to);
    }, 400);
    return () => clearTimeout(t);
  }, [view, location, from, to]);

  // Load real EPA dataset records from FastAPI
  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      fetchHistoricalAQI(dLocation, dFrom, dTo, 1000),
      fetchMonthlySummary(dLocation),
    ])
      .then(([hRes, mRes]) => {
        if (active) {
          setHistoricalData(hRes);
          setMonthlyBarData(mRes);
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error("EPA dataset fetch error:", err);
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [dLocation, dFrom, dTo]);

  return (
    <div>
      <PageHeading title="Historical Air Quality" breadcrumb="Home / Historical" />

      {/* Filter Card */}
      <Card className="mb-3">
        <SectionLabel>Filters</SectionLabel>
        <div className="flex flex-col gap-3 mt-2">
          <Field label="Location / Benchmark State">
            <select
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="border border-gray-400 text-sm px-3 bg-white w-full min-h-[44px]"
            >
              <option value="California">California</option>
              <option value="Texas">Texas</option>
              <option value="Illinois">Illinois</option>
              <option value="New York">New York</option>
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="From" hint="Format: YYYY-MM-DD">
              <input
                type="text"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                placeholder="YYYY-MM-DD"
                className="border border-gray-400 text-sm px-3 w-full font-mono min-h-[44px]"
              />
            </Field>
            <Field label="To" hint="Format: YYYY-MM-DD">
              <input
                type="text"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                placeholder="YYYY-MM-DD"
                className="border border-gray-400 text-sm px-3 w-full font-mono min-h-[44px]"
              />
            </Field>
          </div>
          <div>
            <label className="block text-xs text-brand-header font-medium mb-1">View</label>
            <div className="flex border border-gray-400 overflow-hidden w-full">
              {["daily", "monthly"].map((v) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  className={`flex-1 text-xs min-h-[44px] capitalize font-medium ${
                    view === v ? "bg-gray-700 text-white" : "bg-white text-black hover:bg-gray-100"
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
          <p className="text-xs text-black italic">
            Chart and figures update automatically from processed_daily_aqi_2021_2023.csv.
          </p>
        </div>
      </Card>

      {/* 3 KPI Cards */}
      <div className="flex flex-col md:grid md:grid-cols-3 gap-3 mb-3">
        {[
          { label: "Average API", value: "74", sub: "Annual EPA average" },
          { label: "Highest API", value: "152", sub: "Recorded peak event" },
          { label: "Change vs Prior Year", value: "−8%", sub: "Improving trend" },
        ].map((k) => (
          <Card key={k.label} className="flex items-center justify-between md:flex-col md:text-center md:py-4">
            <div>
              <SectionLabel>{k.label}</SectionLabel>
              <p className="text-xs text-black md:hidden">{k.sub}</p>
            </div>
            <div className="text-right md:text-center">
              <div className="text-3xl font-bold text-black">{k.value}</div>
              <p className="text-xs text-black hidden md:block mt-1">{k.sub}</p>
            </div>
          </Card>
        ))}
      </div>

      {/* Main Chart Slot: Pure D3 Visualizations */}
      <Card className="mb-3">
        <SectionLabel>
          Historical API Trend — {dView.charAt(0).toUpperCase() + dView.slice(1)} View
          {(location !== dLocation || from !== dFrom || to !== dTo || view !== dView) && (
            <span className="text-xs font-normal text-black ml-2">updating…</span>
          )}
        </SectionLabel>

        {loading ? (
          <div className="h-64 flex items-center justify-center text-xs text-gray-500 font-mono">
            Loading EPA dataset records...
          </div>
        ) : dView === "daily" ? (
          <D3HistoricalTimeline data={historicalData} height={320} />
        ) : (
          <D3MonthlyBarChart data={monthlyBarData} height={280} />
        )}
      </Card>

      <Card className="bg-gray-50">
        <p className="text-xs text-black">
          Inspect data trends to identify seasonal patterns, anomaly periods, and long-term changes
          in air quality. Switch between Daily and Monthly views to adjust granularity.
        </p>
      </Card>
    </div>
  );
}

// ─── PAGE 3: Tomorrow's Forecast ──────────────────────────────────────────────

function Forecast({ onNavigate, profileSaved }) {
  const handleAdvisory = () => onNavigate(profileSaved ? "advisory" : "profile");

  return (
    <div>
      <PageHeading title="Tomorrow's Forecast" breadcrumb="Home / Tomorrow's Forecast" />
      <APIScaleReference />

      <Card className="mb-3">
        <SectionLabel>Location</SectionLabel>
        <div className="mt-2">
          <Field label="Select Location">
            <select className="border border-gray-400 text-sm px-3 bg-white w-full md:w-48 min-h-[44px]">
              <option>Kuala Lumpur</option>
              <option>Petaling Jaya</option>
            </select>
          </Field>
        </div>
      </Card>

      {/* Predicted API Card */}
      <Card className="flex flex-col items-center justify-center text-center py-6 mb-3">
        <SectionLabel>Predicted API — Tomorrow</SectionLabel>
        <div className="text-6xl font-bold text-black my-2">118</div>
        <StatusBadge status="Unhealthy" />
        <p className="text-xs text-black mt-2">Date: 4 September 2026 · Kuala Lumpur</p>
      </Card>

      <Card className="mb-3">
        <SectionLabel>Health Warning</SectionLabel>
        <p className="text-sm text-black leading-relaxed">
          Tomorrow's predicted API of 118 is in the Unhealthy range. Individuals with respiratory
          conditions such as asthma, as well as elderly individuals and children, should avoid
          prolonged outdoor exertion. Members of the general public may also begin to experience
          effects and are advised to take precautions.
        </p>
      </Card>

      <Card className="bg-gray-50 mb-3">
        <SectionLabel>What does this mean for me?</SectionLabel>
        <p className="text-xs text-black mb-3">
          Get personalised advice based on your health profile and planned activities.
        </p>
        <PrimaryButton onClick={handleAdvisory} className="w-full md:w-auto">
          {profileSaved ? "View My Advisory →" : "Set Up Health Profile →"}
        </PrimaryButton>
      </Card>

      {/* Pure D3 Hourly Curve */}
      <Card className="mb-3">
        <SectionLabel>Hourly Predicted API — Tomorrow (4 Sep 2026)</SectionLabel>
        <div style={{ width: "100%", height: 200 }}>
          <D3HourlyLineChart data={FORECAST_HOURLY_DATA} height={200} domain={[60, 140]} />
        </div>
      </Card>

      <Card className="bg-gray-50">
        <p className="text-xs text-black">
          Prediction is based on historical air quality patterns and available weather forecast
          data. Actual values may vary. Forecasts are refreshed daily.
        </p>
      </Card>
    </div>
  );
}

// ─── PAGE 4: Health Profile (AI Powered with Exact Wireframe Layout) ──────────

function HealthProfile({ onNavigate, onProfileSave, redirected, onDismissRedirect, setPredictionResult }) {
  const [saved, setSaved] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState("");

  const [age, setAge] = useState("42");
  const [ageTouched, setAgeTouched] = useState(false);
  const [bmi, setBmi] = useState("24.5");
  const [condition, setCondition] = useState("Asthma");
  const [activity, setActivity] = useState("Moderate outdoor activity");
  const [plannedActivity, setPlannedActivity] = useState("Exercise or sport");
  const [aqiExposure, setAqiExposure] = useState("75");

  const [resetPending, setResetPending] = useState(false);

  const ageNum = parseInt(age, 10);
  const ageError = age === "" || isNaN(ageNum) || ageNum < 18 || ageNum > 85;

  const handleSave = async () => {
    if (ageError) return;
    setLoading(true);
    setApiError("");

    try {
      const payload = {
        age: parseInt(age, 10),
        bmi: parseFloat(bmi) || 24.5,
        is_female: 0,
        has_asthma: condition === "Asthma" ? 1 : 0,
        has_copd: condition === "COPD" ? 1 : 0,
        has_heart_disease: condition === "Heart disease" ? 1 : 0,
        has_hypertension: condition === "Heart disease" ? 1 : 0,
        has_diabetes: condition === "Diabetes" ? 1 : 0,
        is_smoker: 0,
        daily_aqi_exposure: parseFloat(aqiExposure) || 75.0,
      };

      // 1. Submit prediction request to FastAPI
      const result = await submitPredictionRequest(payload);
      setPredictionResult(result);

      // 2. Persist to server via RESTful PUT
      try {
        await saveUserProfile("default", {
          id: "default",
          name: "Current Patient",
          health: payload,
          preferred_state: "California",
          notes: `Activity: ${activity}, Planned: ${plannedActivity}`,
        });
      } catch (putErr) {
        console.warn("PUT profile warning:", putErr);
      }

      setSaved(true);
      onProfileSave();
      setCountdown(3);
    } catch (err) {
      setApiError(err.message || "Failed to communicate with AI prediction server.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!saved) return;
    if (countdown <= 0) { onNavigate("advisory"); return; }
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [saved, countdown, onNavigate]);

  const handleResetRequest = () => setResetPending(true);
  const handleResetConfirm = () => {
    setAge("42");
    setBmi("24.5");
    setCondition("Asthma");
    setActivity("Moderate outdoor activity");
    setPlannedActivity("Exercise or sport");
    setAqiExposure("75");
    setResetPending(false);
  };
  const handleResetCancel = () => setResetPending(false);

  return (
    <div>
      <PageHeading title="Health Profile" breadcrumb="Home / Health Profile" />

      {redirected && (
        <StatusNotice
          type="info"
          message="Please complete your health profile to receive personalised air-quality advice."
          onDismiss={onDismissRedirect}
        />
      )}

      {apiError && (
        <div className="mb-4 p-3 bg-red-100 border border-red-200 text-red-700 text-xs font-mono">
          ⚠️ {apiError}
        </div>
      )}

      {/* Countdown popup */}
      {saved && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white border-2 border-brand-header w-full max-w-sm mx-4 p-6 text-center shadow-xl">
            <div className="w-12 h-12 rounded-full bg-green-100 border-2 border-green-500 flex items-center justify-center mx-auto mb-4">
              <span className="text-green-600 text-xl font-bold">✓</span>
            </div>
            <h2 className="font-heading font-semibold text-brand-header text-base mb-1">Profile Saved & Evaluated</h2>
            <p className="text-sm text-black mb-4">
              Taking you to My Advisory in{" "}
              <span className="font-semibold text-brand-header">{countdown}</span> second{countdown !== 1 ? "s" : ""}…
            </p>
            <button
              onClick={() => setCountdown(0)}
              className="bg-brand-cta text-black text-sm font-semibold px-5 min-h-[44px] hover:opacity-90 transition-opacity"
            >
              Go Now →
            </button>
          </div>
        </div>
      )}

      <Card className="mb-4 bg-gray-50">
        <p className="text-sm text-black">
          Enter your health details so the system can provide personalised air-quality advice.
        </p>
      </Card>

      <Card>
        <div className="flex flex-col gap-6">
          {/* Group 1: Personal Information */}
          <fieldset>
            <legend className="text-xs font-mono text-brand-header uppercase tracking-widest border-b-2 border-brand-header/20 w-full pb-1 mb-4">
              Personal Information
            </legend>
            <div className="flex flex-col gap-4">
              <Field label="Age" hint="Enter a value between 18 and 85 (CDC NHIS bounds)">
                <input
                  type="number"
                  value={age}
                  onChange={(e) => { setAge(e.target.value); setAgeTouched(true); }}
                  onBlur={() => setAgeTouched(true)}
                  min={18}
                  max={85}
                  placeholder="e.g. 42"
                  className={`border text-sm px-3 w-full md:w-32 font-mono min-h-[44px] ${
                    ageTouched && ageError ? "border-red-500 bg-red-50" : "border-gray-400"
                  }`}
                />
                {ageTouched && ageError && (
                  <span className="text-xs text-red-600 font-medium">Please enter a valid age between 18 and 85.</span>
                )}
              </Field>

              <Field label="BMI Index" hint="Body Mass Index (10.0 to 70.0)">
                <input
                  type="number"
                  step="0.1"
                  value={bmi}
                  onChange={(e) => setBmi(e.target.value)}
                  className="border border-gray-400 text-sm px-3 w-full md:w-32 font-mono min-h-[44px]"
                />
              </Field>

              <Field label="Medical Condition">
                <select
                  value={condition}
                  onChange={(e) => setCondition(e.target.value)}
                  className="border border-gray-400 text-sm px-3 bg-white w-full min-h-[44px]"
                >
                  <option>Asthma</option>
                  <option>None</option>
                  <option>Heart disease</option>
                  <option>COPD</option>
                  <option>Diabetes</option>
                </select>
              </Field>

              <Field label="Estimated Daily AQI Exposure">
                <input
                  type="number"
                  value={aqiExposure}
                  onChange={(e) => setAqiExposure(e.target.value)}
                  className="border border-gray-400 text-sm px-3 w-full md:w-32 font-mono min-h-[44px]"
                />
              </Field>
            </div>
          </fieldset>

          {/* Group 2: Activity */}
          <fieldset>
            <legend className="text-xs font-mono text-brand-header uppercase tracking-widest border-b-2 border-brand-header/20 w-full pb-1 mb-4">
              Activity
            </legend>
            <div className="flex flex-col gap-4">
              <Field label="Outdoor Activity Level">
                <select
                  value={activity}
                  onChange={(e) => setActivity(e.target.value)}
                  className="border border-gray-400 text-sm px-3 bg-white w-full min-h-[44px]"
                >
                  <option>Moderate outdoor activity</option>
                  <option>Low (mostly indoors)</option>
                  <option>High (frequent outdoor work/sport)</option>
                </select>
              </Field>
              <Field label="Planned Outdoor Activity Tomorrow">
                <select
                  value={plannedActivity}
                  onChange={(e) => setPlannedActivity(e.target.value)}
                  className="border border-gray-400 text-sm px-3 bg-white w-full min-h-[44px]"
                >
                  <option>Exercise or sport</option>
                  <option>None (staying indoors)</option>
                  <option>Light walking</option>
                  <option>Commuting only</option>
                  <option>Outdoor work</option>
                </select>
              </Field>
            </div>
          </fieldset>

          {/* Action CTAs */}
          <div className="border-t border-gray-200 pt-4">
            <PrimaryButton
              onClick={handleSave}
              className={`w-full md:w-auto ${ageError ? "opacity-40 cursor-not-allowed" : ""}`}
              disabled={ageError || loading}
            >
              {loading ? "Running AI Multi-Modal Inference..." : "Save Profile & View My Advisory"}
            </PrimaryButton>
            {ageError && (
              <p className="text-xs text-red-600 mt-2">Please fix the errors above before saving.</p>
            )}

            {/* Reset to Default */}
            <div className="mt-4 pt-4 border-t border-dashed border-gray-200">
              {!resetPending ? (
                <button
                  onClick={handleResetRequest}
                  className="text-xs text-brand-header underline hover:opacity-70 min-h-[44px] flex items-center"
                >
                  Reset to Default
                </button>
              ) : (
                <div className="flex flex-col gap-2">
                  <p className="text-xs text-black font-medium">Reset all fields to default values?</p>
                  <div className="flex gap-2">
                    <SecondaryButton onClick={handleResetConfirm} className="flex-1 md:flex-none text-xs">
                      Yes, Reset
                    </SecondaryButton>
                    <PrimaryButton onClick={handleResetCancel} className="flex-1 md:flex-none text-xs">
                      Cancel
                    </PrimaryButton>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

// ─── PAGE 5: My Advisory (Wireframe Layout + Real AI & D3 Scatter) ─────────────

function MyAdvisory({ onNavigate, predictionResult }) {
  const [populationData, setPopulationData] = useState([]);

  useEffect(() => {
    fetchPopulationDistribution(350)
      .then((res) => setPopulationData(res))
      .catch((err) => console.error("Error fetching population data:", err));
  }, []);

  const riskLevel = predictionResult ? predictionResult.predicted_risk_level : "HIGH RISK";
  const apiValue = predictionResult ? Math.round(predictionResult.predicted_aqi) : 118;
  const statusBadge = predictionResult ? predictionResult.aqi_category : "Unhealthy";
  const zone = predictionResult?.exposure_zone || {
    zone_name: "Group 2: Orange Zone (Personal Sensitivity Advisory)",
    health_suggestion: "Elevated biological vulnerability combined with poor air quality. Reduce strenuous outdoor exercise.",
    theme_color: "#f97316",
    badge_bg: "#FFF7ED",
    badge_text: "#9A3412",
  };

  const recommendations = predictionResult?.recommendations || [
    "Avoid outdoor sports or strenuous workouts; shift exercise to an indoor environment.",
    "Keep quick-relief asthma medication (inhaler) readily accessible throughout the day.",
    "Wear a well-fitted N95/P2 respirator mask if outdoor exposure is unavoidable.",
    "Keep windows closed and run an indoor air purifier, especially during peak afternoon hours.",
  ];

  return (
    <div>
      <PageHeading title="My Advisory" breadcrumb="Home / My Advisory" />

      {/* 2 Summary Cards — Exact Wireframe Layout */}
      <div className="flex flex-col md:grid md:grid-cols-2 gap-3 mb-3">
        <Card className="flex flex-col items-center justify-center text-center py-5">
          <SectionLabel>Health Risk Level</SectionLabel>
          <div className="text-3xl font-bold text-black my-2 uppercase">{riskLevel}</div>
          <p className="text-xs text-black">
            {predictionResult
              ? `Model 1 Calibrated Sensitivity: ${(predictionResult.calibrated_vulnerability * 100).toFixed(1)}%`
              : "Based on your profile and tomorrow's forecast"}
          </p>
        </Card>
        <Card className="flex flex-col items-center justify-center text-center py-5">
          <SectionLabel>Tomorrow's Predicted API</SectionLabel>
          <div className="text-3xl font-bold text-black my-2">{apiValue}</div>
          <StatusBadge status={statusBadge} />
          <p className="text-xs text-black mt-1">Model 2 Continuous AI Regressor Projection</p>
        </Card>
      </div>

      {/* Assigned Exposure Zone Banner */}
      <div
        className="p-4 border-2 mb-3 rounded"
        style={{ borderColor: zone.theme_color, backgroundColor: zone.badge_bg }}
      >
        <div className="flex items-center justify-between mb-1">
          <span
            className="px-3 py-0.5 text-xs font-bold rounded"
            style={{ backgroundColor: zone.theme_color, color: "#ffffff" }}
          >
            {zone.zone_name}
          </span>
          {predictionResult && (
            <span className="text-xs font-mono font-semibold" style={{ color: zone.badge_text }}>
              Interaction Index: {predictionResult.interaction_index}
            </span>
          )}
        </div>
        <p className="text-sm font-medium mt-1 leading-relaxed" style={{ color: zone.badge_text }}>
          {zone.health_suggestion}
        </p>
      </div>

      {/* Pure D3 Multi-Modal Risk Matrix Scatter Plot */}
      <Card className="mb-3">
        <div className="flex items-center justify-between mb-2">
          <SectionLabel>Multi-Modal Risk Matrix (CDC Population Distribution)</SectionLabel>
          <span className="text-xs font-mono text-red-600 font-bold">★ Pulsing Marker = Your Position</span>
        </div>
        <D3RiskMatrixScatter
          data={populationData}
          userPoint={{
            p_hat: predictionResult?.calibrated_vulnerability ?? 0.43,
            aqi: predictionResult?.predicted_aqi ?? 118,
          }}
          height={320}
        />
      </Card>

      {/* Berkeley Earth Cigarette Equivalence & WHO AQHI */}
      {predictionResult && (
        <Card className="mb-3 bg-gray-50">
          <SectionLabel>Berkeley Earth Cigarette Equivalence & WHO AQHI</SectionLabel>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 mt-2 text-center">
            <div className="bg-white p-2.5 border border-gray-200">
              <span className="text-[11px] text-gray-500">Involuntary Inhalation</span>
              <div className="text-xl font-bold text-brand-header">
                ~{predictionResult.cigarette_equivalent.base_cigs_day} cigs/day
              </div>
            </div>
            <div className="bg-white p-2.5 border border-gray-200">
              <span className="text-[11px] text-gray-500">Effective Biological Load</span>
              <div className="text-xl font-bold text-brand-cta">
                ~{predictionResult.cigarette_equivalent.effective_cigs_day} cigs/day
              </div>
            </div>
            <div className="bg-white p-2.5 border border-gray-200">
              <span className="text-[11px] text-gray-500">WHO AQHI Score</span>
              <div className="text-xl font-bold text-brand-secondary">
                {predictionResult.who_aqhi.official_aqhi} / 10
              </div>
            </div>
          </div>
          <p className="text-xs text-gray-700 mt-2 leading-relaxed">
            {predictionResult.cigarette_equivalent.synergistic_alert}
          </p>
        </Card>
      )}

      {/* Personalized Recommendations */}
      <Card className="mb-3">
        <SectionLabel>Personalised Recommendations</SectionLabel>
        <ul className="mt-2 flex flex-col gap-3" role="list">
          {recommendations.map((rec, i) => (
            <li key={i} className="flex gap-3 items-start text-sm text-black">
              <span className="mt-0.5 w-6 h-6 flex-shrink-0 border border-gray-400 bg-gray-100 flex items-center justify-center text-xs font-mono text-black">
                {i + 1}
              </span>
              <span className="leading-relaxed">{rec}</span>
            </li>
          ))}
        </ul>
      </Card>

      {/* Why you are seeing this advice */}
      <Card className="mb-3 bg-gray-50">
        <SectionLabel>Why you are seeing this advice</SectionLabel>
        <div className="mt-2 flex flex-col md:grid md:grid-cols-3 gap-3 text-sm text-black">
          {[
            {
              label: "Profile",
              text: predictionResult
                ? `Calibrated vulnerability probability of ${(predictionResult.calibrated_vulnerability * 100).toFixed(1)}% derived from chronic biomarker history.`
                : "Age 42, diagnosed with Asthma. Classified as a sensitive individual requiring elevated caution.",
            },
            {
              label: "Forecast",
              text: `Predicted API of ${apiValue} places ambient atmospheric conditions in the ${statusBadge} range.`,
            },
            {
              label: "Planned Activity",
              text: "Exercise or sport is a high-exertion outdoor activity, multiplying pulmonary inhalation rate.",
            },
          ].map((item) => (
            <div key={item.label} className="border border-gray-200 bg-white p-3">
              <div className="text-xs font-mono text-black mb-1">{item.label}</div>
              <p>{item.text}</p>
            </div>
          ))}
        </div>
      </Card>

      {/* Edit Health Profile */}
      <Card className="bg-white flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <p className="text-sm text-black">Update your health details to refine this advisory.</p>
        <SecondaryButton onClick={() => onNavigate("profile")} className="w-full md:w-auto">
          Edit Health Profile
        </SecondaryButton>
      </Card>
    </div>
  );
}

// ─── APP SHELL (Exact Wireframe Styling & Layout) ──────────────────────────────

export default function App() {
  const [page, setPage] = useState("air-quality");
  const [pageHistory, setPageHistory] = useState([]);
  const [showOnboarding, setShowOnboarding] = useState(true);
  const [profileSaved, setProfileSaved] = useState(false);
  const [redirectedToProfile, setRedirectedToProfile] = useState(false);
  const [predictionResult, setPredictionResult] = useState(null);

  const navigateTo = (id) => {
    setPageHistory((h) => [...h, page]);
    setPage(id);
  };

  const handleNavClick = (id) => {
    if (id === "advisory" && !profileSaved) {
      setRedirectedToProfile(true);
      navigateTo("profile");
    } else {
      navigateTo(id);
    }
  };

  const handleBack = () => {
    setPageHistory((h) => {
      const prev = h[h.length - 1];
      if (prev !== undefined) setPage(prev);
      return h.slice(0, -1);
    });
  };

  return (
    <div className="min-h-full flex flex-col bg-white font-body">
      {showOnboarding && <OnboardingModal onClose={() => setShowOnboarding(false)} />}

      {/* Header — Dark Steel Blue (#294A70), Poppins title + inline desktop nav */}
      <header className="bg-brand-header px-4 md:px-6 py-0 shadow-sm">
        <div className="max-w-5xl mx-auto flex items-stretch gap-4">
          <div className="flex items-center gap-3 py-3 flex-shrink-0">
            <div className="w-8 h-8 border-2 border-white/40 bg-white/20 flex items-center justify-center text-xs font-mono text-white flex-shrink-0">
              API
            </div>
            <h1 className="text-sm md:text-base font-heading font-semibold text-white tracking-tight leading-tight">
              Personal Health Advisory System
            </h1>
          </div>

          <nav className="ml-auto hidden md:flex items-stretch">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                onClick={() => handleNavClick(item.id)}
                className={`relative px-4 text-xs font-medium transition-colors flex flex-col items-center justify-center gap-0.5 border-b-2 ${
                  page === item.id
                    ? "border-brand-cta text-white bg-white/10"
                    : "border-transparent text-white/70 hover:text-white hover:bg-white/10"
                }`}
              >
                <span>{item.label}</span>
                {item.id === "advisory" && !profileSaved && page !== item.id && (
                  <span className="text-[10px] text-white/50 leading-tight">(profile required)</span>
                )}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {/* Mobile Nav */}
      <MobileNav
        page={page}
        onNavigate={handleNavClick}
        onBack={handleBack}
        canGoBack={pageHistory.length > 0}
        onOpenGuide={() => setShowOnboarding(true)}
        profileSaved={profileSaved}
      />

      {/* Page Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 md:px-6 py-4 md:py-6">
        {page === "air-quality" && (
          <CurrentAirQuality onNavigate={handleNavClick} profileSaved={profileSaved} />
        )}
        {page === "historical" && <Historical />}
        {page === "forecast" && (
          <Forecast onNavigate={handleNavClick} profileSaved={profileSaved} />
        )}
        {page === "profile" && (
          <HealthProfile
            onNavigate={navigateTo}
            onProfileSave={() => setProfileSaved(true)}
            redirected={redirectedToProfile}
            onDismissRedirect={() => setRedirectedToProfile(false)}
            setPredictionResult={setPredictionResult}
          />
        )}
        {page === "advisory" && (
          <MyAdvisory onNavigate={navigateTo} predictionResult={predictionResult} />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-brand-header/20 bg-white py-3">
        <div className="max-w-5xl mx-auto px-4 md:px-6 flex items-center justify-between">
          <p className="text-xs font-mono text-brand-header">© 2026 · Group 5 · COS30049</p>
          <button
            onClick={() => setShowOnboarding(true)}
            className="text-xs text-brand-secondary underline hover:text-brand-header min-h-[44px] flex items-center"
          >
            ? Help / Introduction
          </button>
        </div>
      </footer>
    </div>
  );
}
