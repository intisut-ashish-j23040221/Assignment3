import { useState, useEffect } from "react";
import {
  ResponsiveContainer,
  LineChart,
  BarChart,
  Line,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";

type Page = "air-quality" | "historical" | "forecast" | "profile" | "advisory";

const NAV_ITEMS: { id: Page; label: string }[] = [
  { id: "air-quality", label: "Current Air Quality" },
  { id: "historical", label: "Historical" },
  { id: "forecast", label: "Tomorrow's Forecast" },
  { id: "profile", label: "Health Profile" },
  { id: "advisory", label: "My Advisory" },
];

// Malaysian DOE API scale with standard colour coding — H2, H6
// Text colours verified WCAG AA: black on all except Hazardous (white, 10.02:1)
const API_SCALE = [
  { label: "Good",          range: "0–50",    bg: "#22c55e", text: "#000000", weight: "font-normal"  },
  { label: "Moderate",      range: "51–100",  bg: "#eab308", text: "#000000", weight: "font-normal"  },
  { label: "Unhealthy",     range: "101–200", bg: "#f97316", text: "#000000", weight: "font-semibold" },
  { label: "Very Unhealthy",range: "201–300", bg: "#ef4444", text: "#000000", weight: "font-semibold" },
  { label: "Hazardous",     range: ">300",    bg: "#7f1d1d", text: "#ffffff", weight: "font-bold"    },
];

const ONBOARDING_STEPS = [
  {
    step: 1,
    title: "Select your location and view current API",
    body: "Use the Current Air Quality page to choose your location and see the latest API reading. The API (Air Pollution Index) value shows how clean or polluted the air is at any given moment.",
    page: "Current Air Quality" as const,
  },
  {
    step: 2,
    title: "Explore historical air-quality trends using filters",
    body: "The Historical page lets you apply date range and location filters to view past API data. Use the Daily, Monthly, or Yearly toggle to examine trends over time.",
    page: "Historical" as const,
  },
  {
    step: 3,
    title: "Check tomorrow's predicted API",
    body: "The Tomorrow's Forecast page shows the predicted API for the next day based on historical patterns and weather data. Use this to plan your outdoor activities in advance.",
    page: "Tomorrow's Forecast" as const,
  },
  {
    step: 4,
    title: "Complete your health profile to receive personalised advice",
    body: "Enter your age, medical condition, and planned activities on the Health Profile page. The system will use this information to generate personalised air-quality recommendations on the My Advisory page.",
    page: "Health Profile" as const,
  },
];

// ─── Chart sample data ───────────────────────────────────────────────────────

// Current Air Quality — hourly API readings for the last 24 h (Kuala Lumpur)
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

// Historical — daily readings for Dec 2024
const HISTORICAL_DAILY = [
  { period: "Dec 1",  api: 58 }, { period: "Dec 2",  api: 62 }, { period: "Dec 3",  api: 65 },
  { period: "Dec 4",  api: 70 }, { period: "Dec 5",  api: 68 }, { period: "Dec 6",  api: 72 },
  { period: "Dec 7",  api: 75 }, { period: "Dec 8",  api: 80 }, { period: "Dec 9",  api: 77 },
  { period: "Dec 10", api: 74 }, { period: "Dec 11", api: 69 }, { period: "Dec 12", api: 65 },
  { period: "Dec 13", api: 62 }, { period: "Dec 14", api: 68 }, { period: "Dec 15", api: 73 },
  { period: "Dec 16", api: 78 }, { period: "Dec 17", api: 82 }, { period: "Dec 18", api: 85 },
  { period: "Dec 19", api: 80 }, { period: "Dec 20", api: 76 }, { period: "Dec 21", api: 71 },
  { period: "Dec 22", api: 68 }, { period: "Dec 23", api: 65 }, { period: "Dec 24", api: 60 },
  { period: "Dec 25", api: 63 }, { period: "Dec 26", api: 67 }, { period: "Dec 27", api: 70 },
  { period: "Dec 28", api: 68 }, { period: "Dec 29", api: 65 }, { period: "Dec 30", api: 62 },
  { period: "Dec 31", api: 59 },
];

// Historical — monthly averages 2024. Peak Oct = 152, annual avg = 74.
const HISTORICAL_MONTHLY = [
  { period: "Jan", api: 65 }, { period: "Feb", api: 58 }, { period: "Mar", api: 72 },
  { period: "Apr", api: 68 }, { period: "May", api: 75 }, { period: "Jun", api: 82 },
  { period: "Jul", api: 78 }, { period: "Aug", api: 88 }, { period: "Sep", api: 95 },
  { period: "Oct", api: 152 }, { period: "Nov", api: 71 }, { period: "Dec", api: 63 },
];

// Historical — yearly averages 2020–2024. 2024 avg 74; change vs 2023 = −8% → 2023 ≈ 80.
const HISTORICAL_YEARLY = [
  { period: "2020", api: 82 }, { period: "2021", api: 79 },
  { period: "2022", api: 85 }, { period: "2023", api: 80 }, { period: "2024", api: 74 },
];

const HISTORICAL_DATA: Record<string, { period: string; api: number }[]> = {
  daily: HISTORICAL_DAILY,
  monthly: HISTORICAL_MONTHLY,
  yearly: HISTORICAL_YEARLY,
};

// Forecast — hourly predicted API for tomorrow, peaking at 118 around midday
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

// ─── Shared chart primitives ──────────────────────────────────────────────────

// Custom tooltip using brand colours
function ChartTooltip({ active, payload, label }: {
  active?: boolean;
  payload?: { value: number }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-brand-header/30 px-3 py-2 text-xs shadow-sm">
      <p className="font-mono text-brand-header mb-0.5">{label}</p>
      <p className="font-semibold text-brand-header">API: {payload[0].value}</p>
    </div>
  );
}

// Chart threshold lines use the same band colours as the scale reference — H4 consistency
function APIReferenceLines() {
  return (
    <>
      <ReferenceLine y={50}  stroke="#eab308" strokeDasharray="4 3" strokeWidth={1.5} label={{ value: "50 — Moderate", position: "insideTopRight", fontSize: 10, fill: "#92400e" }} />
      <ReferenceLine y={100} stroke="#f97316" strokeDasharray="4 3" strokeWidth={1.5} label={{ value: "100 — Unhealthy", position: "insideTopRight", fontSize: 10, fill: "#c2410c" }} />
    </>
  );
}

// ─── API Scale Reference (H2, H6, Miller's Law) ────────────────────────────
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
// H10: Help & documentation. Fitts's Law: all controls ≥ 44 px touch target.
function OnboardingModal({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0);
  const current = ONBOARDING_STEPS[step];
  const isFirst = step === 0;
  const isLast = step === ONBOARDING_STEPS.length - 1;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-gray-800 opacity-50" onClick={onClose} />
      <div className="relative z-10 bg-white border-2 border-brand-header w-full max-w-lg">
        {/* Header — brand steel blue */}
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
        {/* Progress bar — brand orange for active segment */}
        <div className="flex gap-1 px-4 pt-4" role="progressbar" aria-valuenow={step + 1} aria-valuemax={ONBOARDING_STEPS.length}>
          {ONBOARDING_STEPS.map((_, i) => (
            <div
              key={i}
              className={`h-1.5 flex-1 ${i === step ? "bg-brand-cta" : "bg-gray-200"}`}
            />
          ))}
        </div>
        {/* Content */}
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
        {/* Footer */}
        <div className="flex items-center justify-between border-t border-gray-200 px-4 py-3 bg-gray-50 gap-2">
          <button
            onClick={onClose}
            className="text-xs text-black underline hover:text-black min-h-[44px] px-2"
          >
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

// ─── Mobile drawer navigation ──────────────────────────────────────────────────
// H4: Consistency. Jakob's Law: standard hamburger pattern.
// Hick's Law: drawer hides 4 of 5 nav options until needed.
// Fitts's Law: drawer items min-h-[44px], hamburger button min-h-[44px].
function MobileNav({
  page,
  onNavigate,
  onBack,
  canGoBack,
  onOpenGuide,
  profileSaved,
}: {
  page: Page;
  onNavigate: (p: Page) => void;
  onBack: () => void;
  canGoBack: boolean;
  onOpenGuide: () => void;
  profileSaved: boolean;
}) {
  const [open, setOpen] = useState(false);
  const currentLabel = NAV_ITEMS.find((n) => n.id === page)?.label ?? "";

  const handleNav = (id: Page) => {
    onNavigate(id);
    setOpen(false);
  };

  return (
    <>
      {/* Mobile top bar — white bg, brand text */}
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
            {/* Drawer header — brand steel blue */}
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
                    page === item.id
                      ? "bg-brand-header text-white font-medium"
                      : "text-gray-800 hover:bg-brand-header/10"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className={`w-5 h-5 flex items-center justify-center border text-xs font-mono flex-shrink-0 ${
                      page === item.id
                        ? "border-white/40 bg-white/20 text-white"
                        : "border-gray-300 bg-gray-100 text-gray-500"
                    }`}>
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

// ─── Desktop nav ───────────────────────────────────────────────────────────────


// ─── Shared primitives ────────────────────────────────────────────────────────
function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`border border-gray-300 bg-white p-4 ${className}`}>
      {children}
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-xs font-mono font-bold text-brand-header uppercase tracking-widest mb-1">{children}</p>
  );
}

function PageHeading({ title, breadcrumb }: { title: string; breadcrumb: string }) {
  return (
    <div className="mb-5 border-b-2 border-brand-header/20 pb-4">
      <p className="text-xs font-mono text-black mb-1 truncate">{breadcrumb}</p>
      {/* Poppins for all page headings — H4 consistency */}
      <h2 className="text-lg font-heading font-semibold text-brand-header">{title}</h2>
    </div>
  );
}

// H5 - Error prevention: consistently styled field wrapper with hint support
function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="block text-xs text-brand-header font-medium">{label}</label>
      {children}
      {hint && <span className="text-xs text-black font-mono">{hint}</span>}
    </div>
  );
}

// H4 - Primary CTA: Bright Orange (#F4A022) with black text (contrast 9.90:1 — AAA)
function PrimaryButton({
  onClick,
  children,
  className = "",
  disabled = false,
}: {
  onClick?: () => void;
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`bg-brand-cta border border-brand-cta text-black text-sm px-5 min-h-[44px] font-semibold hover:opacity-90 transition-opacity ${className}`}
    >
      {children}
    </button>
  );
}

// H4 - Secondary button: Deep Blue (#2E4A9B) with white text (contrast 8.17:1 — AAA)
function SecondaryButton({
  onClick,
  children,
  className = "",
}: {
  onClick?: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`bg-brand-secondary border border-brand-secondary text-white text-sm px-4 min-h-[44px] font-medium hover:opacity-90 transition-opacity ${className}`}
    >
      {children}
    </button>
  );
}

// H1 - System status notice
function StatusNotice({
  type,
  message,
  onDismiss,
}: {
  type: "info" | "success";
  message: string;
  onDismiss?: () => void;
}) {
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

// H6 - Status badge uses the same colour scale as APIScaleReference for consistency (H4).
// All contrast ratios verified ≥ 4.5:1 against their text colour.
const STATUS_BADGE_COLOURS: Record<string, { bg: string; text: string; weight: string }> = {
  Good:            { bg: "#22c55e", text: "#000000", weight: "font-normal"  },
  Moderate:        { bg: "#eab308", text: "#000000", weight: "font-normal"  },
  Unhealthy:       { bg: "#f97316", text: "#000000", weight: "font-semibold" },
  "Very Unhealthy":{ bg: "#ef4444", text: "#000000", weight: "font-semibold" },
  Hazardous:       { bg: "#7f1d1d", text: "#ffffff", weight: "font-bold"    },
};

function StatusBadge({ status }: { status: string }) {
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

// ─── Page 1: Current Air Quality ──────────────────────────────────────────────
// H6/H10: pollutant reference data — full names + safe threshold context
const POLLUTANTS = [
  { label: "PM2.5", value: "24 µg/m³", name: "Fine Particles", note: "Safe: <25 µg/m³" },
  { label: "PM10",  value: "38 µg/m³", name: "Coarse Particles", note: "Safe: <50 µg/m³" },
  { label: "O3",    value: "61 ppb",   name: "Ozone", note: "Safe: <70 ppb" },
  { label: "NO2",   value: "18 ppb",   name: "Nitrogen Dioxide", note: "Safe: <100 ppb" },
  { label: "CO",    value: "0.4 ppm",  name: "Carbon Monoxide", note: "Safe: <9 ppm" },
];

function CurrentAirQuality({
  onNavigate,
  profileSaved,
}: {
  onNavigate: (p: Page) => void;
  profileSaved: boolean;
}) {
  const handleAdvisory = () => onNavigate(profileSaved ? "advisory" : "profile");
  const [glossaryOpen, setGlossaryOpen] = useState(false);

  return (
    <div>
      <PageHeading title="Current Air Quality" breadcrumb="Home / Current Air Quality" />

      {/* H2, H6, Miller: API scale reference always visible on this page */}
      <APIScaleReference />

      {/* Location + Update */}
      <Card className="mb-3">
        <SectionLabel>Location</SectionLabel>
        <div className="flex flex-col gap-3 mt-2 md:flex-row md:items-end">
          <Field label="Select Location">
            <select className="border border-gray-400 text-sm px-3 bg-white w-full md:w-48 min-h-[44px]">
              <option>Kuala Lumpur</option>
              <option>Petaling Jaya</option>
              <option>Shah Alam</option>
            </select>
          </Field>
          {/* H4: primary action style */}
          <PrimaryButton className="w-full md:w-auto">Update</PrimaryButton>
        </div>
      </Card>

      {/* Current API Value — stacked on mobile */}
      <div className="flex flex-col md:grid md:gap-4 md:mb-4 gap-3 mb-3" style={{ gridTemplateColumns: "1fr 2fr" }}>
        <Card className="flex flex-col items-center justify-center text-center py-6">
          <SectionLabel>Current API Value</SectionLabel>
          <div className="text-6xl font-bold text-black my-2">87</div>
          {/* H6: StatusBadge with visual weight */}
          <StatusBadge status="Moderate" />
          <p className="text-xs text-brand-header mt-2">Kuala Lumpur · Updated just now</p>
        </Card>

        <Card>
          <SectionLabel>Health Risk Summary</SectionLabel>
          {/* H2: plain language, no US-AQI jargon */}
          <p className="text-sm text-black mb-4 leading-relaxed">
            Air quality is at a moderate level. Most people can carry out normal activities. Those
            with existing respiratory or heart conditions should take care during prolonged outdoor
            exertion.
          </p>
          <SectionLabel>Pollutant Breakdown</SectionLabel>
          {/* Miller: 5 items, within 7±2 */}
          <div className="grid grid-cols-3 md:grid-cols-5 gap-2 mt-1">
            {POLLUTANTS.map((p) => (
              <div key={p.label} className="border border-gray-300 bg-gray-50 p-2 text-center">
                <div className="text-xs font-mono text-black">{p.label}</div>
                <div className="text-xs font-semibold text-black mt-1">{p.value}</div>
              </div>
            ))}
          </div>

          {/* H6, H10: collapsible glossary — full names + safe thresholds
              so users don't need prior knowledge to interpret readings */}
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

      <Card className="mb-3">
        <SectionLabel>API – Last 24 Hours</SectionLabel>
        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={LAST_24H_DATA} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
            <XAxis
              dataKey="time"
              tick={{ fontSize: 10, fill: "#6b7280" }}
              interval={3}
              tickLine={false}
            />
            <YAxis
              domain={[0, 150]}
              tick={{ fontSize: 10, fill: "#6b7280" }}
              tickLine={false}
              axisLine={false}
              width={30}
            />
            <Tooltip content={<ChartTooltip />} />
            <APIReferenceLines />
            <Line
              type="monotone"
              dataKey="api"
              stroke="#294A70"
              strokeWidth={2}
              dot={false}
              activeDot={{ fill: "#F4A022", r: 5, strokeWidth: 0 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </Card>

      <Card className="bg-gray-50">
        <SectionLabel>Quick Recommendation</SectionLabel>
        <p className="text-sm text-black mb-3">
          Air quality is moderate. Most people can continue normal outdoor activities. Individuals
          with respiratory or heart conditions should limit prolonged outdoor exertion.
        </p>
        {/* H4: consistent CTA; Fitts: full-width on mobile */}
        <PrimaryButton onClick={handleAdvisory} className="w-full md:w-auto">
          {profileSaved
            ? "View My Advisory →"
            : "Set Up Health Profile for Personalised Advice →"}
        </PrimaryButton>
      </Card>
    </div>
  );
}

// ─── Page 2: Historical ───────────────────────────────────────────────────────
function Historical() {
  const [view, setView] = useState<"daily" | "monthly" | "yearly">("monthly");
  const [location, setLocation] = useState("Kuala Lumpur");
  const [from, setFrom] = useState("2024-01-01");
  const [to, setTo] = useState("2024-12-31");

  // Debounced display values — chart/KPIs update 400ms after the user stops changing filters
  const [dView, setDView] = useState(view);
  const [dLocation, setDLocation] = useState(location);
  const [dFrom, setDFrom] = useState(from);
  const [dTo, setDTo] = useState(to);

  useEffect(() => {
    const t = setTimeout(() => { setDView(view); setDLocation(location); setDFrom(from); setDTo(to); }, 400);
    return () => clearTimeout(t);
  }, [view, location, from, to]);

  return (
    <div>
      <PageHeading title="Historical Air Quality" breadcrumb="Home / Historical" />

      <Card className="mb-3">
        <SectionLabel>Filters</SectionLabel>
        <div className="flex flex-col gap-3 mt-2">
          <Field label="Location">
            <select
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="border border-gray-400 text-sm px-3 bg-white w-full min-h-[44px]"
            >
              <option>Kuala Lumpur</option>
              <option>Petaling Jaya</option>
            </select>
          </Field>
          {/* H5: date format hint prevents entry errors */}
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
            {/* Hick's Law: toggle between 3 options only */}
            <div className="flex border border-gray-400 overflow-hidden w-full">
              {(["daily", "monthly", "yearly"] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setView(v)}
                  className={`flex-1 text-xs min-h-[44px] capitalize font-medium ${
                    view === v
                      ? "bg-gray-700 text-white"
                      : "bg-white text-black hover:bg-gray-100"
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>
          {/* Live update indicator — Visibility of System Status */}
          <p className="text-xs text-black italic">Chart and figures update automatically as you change filters.</p>
        </div>
      </Card>

      {/* Miller: 3 KPI cards — within chunk limit */}
      <div className="flex flex-col md:grid md:grid-cols-3 gap-3 mb-3">
        {[
          { label: "Average API", value: "74", sub: "Annual average (2024)" },
          { label: "Highest API", value: "152", sub: "Recorded: Oct 2024" },
          { label: "Change vs Prior Year", value: "−8%", sub: "Compared to 2023" },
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

      <Card className="mb-3">
        <SectionLabel>
          Historical API Trend — {dView.charAt(0).toUpperCase() + dView.slice(1)} View
          {(location !== dLocation || from !== dFrom || to !== dTo || view !== dView) && (
            <span className="text-xs font-normal text-black ml-2">updating…</span>
          )}
        </SectionLabel>
        <div style={{ width: "100%", height: 220 }}>
        <ResponsiveContainer width="100%" height="100%">
          {dView === "daily" ? (
            <LineChart data={HISTORICAL_DATA[dView]} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis
                dataKey="period"
                tick={{ fontSize: 10, fill: "#6b7280" }}
                interval={4}
                tickLine={false}
              />
              <YAxis
                domain={[0, 180]}
                tick={{ fontSize: 10, fill: "#6b7280" }}
                tickLine={false}
                axisLine={false}
                width={30}
              />
              <Tooltip content={<ChartTooltip />} />
              <APIReferenceLines />
              <Line
                type="monotone"
                dataKey="api"
                stroke="#294A70"
                strokeWidth={2}
                dot={false}
                activeDot={{ fill: "#F4A022", r: 5, strokeWidth: 0 }}
              />
            </LineChart>
          ) : (
            <BarChart data={HISTORICAL_DATA[dView]} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" vertical={false} />
              <XAxis
                dataKey="period"
                tick={{ fontSize: 10, fill: "#6b7280" }}
                tickLine={false}
              />
              <YAxis
                domain={[0, 180]}
                tick={{ fontSize: 10, fill: "#6b7280" }}
                tickLine={false}
                axisLine={false}
                width={30}
              />
              <Tooltip content={<ChartTooltip />} />
              <APIReferenceLines />
              <Bar
                dataKey="api"
                fill="#294A70"
                radius={[2, 2, 0, 0]}
                activeBar={{ fill: "#F4A022" }}
              />
            </BarChart>
          )}
        </ResponsiveContainer>
        </div>
      </Card>

      <Card className="bg-gray-50">
        <p className="text-xs text-black">
          Inspect data trends to identify seasonal patterns, anomaly periods, and long-term changes
          in air quality. Switch between Daily, Monthly, and Yearly views to adjust granularity.
        </p>
      </Card>
    </div>
  );
}

// ─── Page 3: Tomorrow's Forecast ──────────────────────────────────────────────
function Forecast({
  onNavigate,
  profileSaved,
}: {
  onNavigate: (p: Page) => void;
  profileSaved: boolean;
}) {
  const handleAdvisory = () => onNavigate(profileSaved ? "advisory" : "profile");

  return (
    <div>
      <PageHeading title="Tomorrow's Forecast" breadcrumb="Home / Tomorrow's Forecast" />

      {/* H2, H6: scale reference on forecast page too */}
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

      {/* Predicted API — full-width on mobile, left column on desktop */}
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
        {/* H4: consistent primary CTA; Fitts: full-width on mobile */}
        <PrimaryButton onClick={handleAdvisory} className="w-full md:w-auto">
          {profileSaved ? "View My Advisory →" : "Set Up Health Profile →"}
        </PrimaryButton>
      </Card>

      <Card className="mb-3">
        <SectionLabel>Hourly Predicted API — Tomorrow (4 Sep 2026)</SectionLabel>
        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={FORECAST_HOURLY_DATA} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
            <XAxis
              dataKey="time"
              tick={{ fontSize: 10, fill: "#6b7280" }}
              interval={3}
              tickLine={false}
            />
            <YAxis
              domain={[60, 140]}
              tick={{ fontSize: 10, fill: "#6b7280" }}
              tickLine={false}
              axisLine={false}
              width={30}
            />
            <Tooltip content={<ChartTooltip />} />
            <ReferenceLine
              y={100}
              stroke="#f97316"
              strokeDasharray="4 3"
              strokeWidth={1.5}
              label={{ value: "100 — Unhealthy", position: "insideTopRight", fontSize: 10, fill: "#c2410c" }}
            />
            <Line
              type="monotone"
              dataKey="api"
              stroke="#294A70"
              strokeWidth={2}
              dot={false}
              activeDot={{ fill: "#F4A022", r: 5, strokeWidth: 0 }}
            />
          </LineChart>
        </ResponsiveContainer>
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

// ─── Page 4: Health Profile ───────────────────────────────────────────────────
function HealthProfile({
  onNavigate,
  onProfileSave,
  redirected,
  onDismissRedirect,
}: {
  onNavigate: (p: Page) => void;
  onProfileSave: () => void;
  redirected: boolean;
  onDismissRedirect: () => void;
}) {
  const [saved, setSaved] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const [age, setAge] = useState("42");
  const [ageTouched, setAgeTouched] = useState(false);
  const ageNum = parseInt(age, 10);
  const ageError = age === "" || isNaN(ageNum) || ageNum < 1 || ageNum > 120;
  // H3 + Fitts: two-step confirm prevents accidental reset of health data
  const [resetPending, setResetPending] = useState(false);

  const handleSave = () => {
    setSaved(true);
    onProfileSave();
    setCountdown(3);
  };

  useEffect(() => {
    if (!saved) return;
    if (countdown <= 0) { onNavigate("advisory"); return; }
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [saved, countdown, onNavigate]);

  const handleResetRequest = () => setResetPending(true);
  const handleResetConfirm = () => setResetPending(false); // prototype: clears confirm state only
  const handleResetCancel = () => setResetPending(false);

  return (
    <div>
      <PageHeading title="Health Profile" breadcrumb="Home / Health Profile" />

      {/* H1, H3: explain redirect so user knows why they landed here */}
      {redirected && (
        <StatusNotice
          type="info"
          message="Please complete your health profile to receive personalised air-quality advice."
          onDismiss={onDismissRedirect}
        />
      )}

      {/* H1: success pop-up — Visibility of System Status */}
      {saved && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white border-2 border-brand-header w-full max-w-sm mx-4 p-6 text-center shadow-xl">
            <div className="w-12 h-12 rounded-full bg-green-100 border-2 border-green-500 flex items-center justify-center mx-auto mb-4">
              <span className="text-green-600 text-xl font-bold">✓</span>
            </div>
            <h2 className="font-heading font-semibold text-brand-header text-base mb-1">Profile Saved</h2>
            <p className="text-sm text-black mb-4">
              Taking you to My Advisory in{" "}
              <span className="font-semibold text-brand-header">{countdown}</span> second{countdown !== 1 ? "s" : ""}…
            </p>
            <button
              onClick={() => { setCountdown(0); }}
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

      {/* Miller's Law: chunked into 2 groups with clear labels */}
      <Card>
        <div className="flex flex-col gap-6">

          {/* Group 1: Personal Information */}
          <fieldset>
            <legend className="text-xs font-mono text-brand-header uppercase tracking-widest border-b-2 border-brand-header/20 w-full pb-1 mb-4">
              Personal Information
            </legend>
            <div className="flex flex-col gap-4">
              {/* H5: age validation — error message + disabled save on invalid input */}
              <Field label="Age" hint="Enter a value between 1 and 120">
                <input
                  type="number"
                  value={age}
                  onChange={(e) => { setAge(e.target.value); setAgeTouched(true); }}
                  onBlur={() => setAgeTouched(true)}
                  min={1}
                  max={120}
                  placeholder="e.g. 42"
                  className={`border text-sm px-3 w-full md:w-32 font-mono min-h-[44px] ${ageTouched && ageError ? "border-red-500 bg-red-50" : "border-gray-400"}`}
                />
                {ageTouched && ageError && (
                  <span className="text-xs text-red-600 font-medium">Please enter a valid age between 1 and 120.</span>
                )}
              </Field>
              <Field label="Medical Condition">
                <select className="border border-gray-400 text-sm px-3 bg-white w-full min-h-[44px]">
                  <option>Asthma</option>
                  <option>None</option>
                  <option>Heart disease</option>
                  <option>COPD</option>
                  <option>Allergic rhinitis</option>
                  <option>Diabetes</option>
                </select>
              </Field>
            </div>
          </fieldset>

          {/* Group 2: Activity — Miller: separate chunk */}
          <fieldset>
            <legend className="text-xs font-mono text-brand-header uppercase tracking-widest border-b-2 border-brand-header/20 w-full pb-1 mb-4">
              Activity
            </legend>
            <div className="flex flex-col gap-4">
              <Field label="Outdoor Activity Level">
                <select className="border border-gray-400 text-sm px-3 bg-white w-full min-h-[44px]">
                  <option>Moderate outdoor activity</option>
                  <option>Low (mostly indoors)</option>
                  <option>High (frequent outdoor work/sport)</option>
                </select>
              </Field>
              <Field label="Planned Outdoor Activity Tomorrow">
                <select className="border border-gray-400 text-sm px-3 bg-white w-full min-h-[44px]">
                  <option>Exercise or sport</option>
                  <option>None (staying indoors)</option>
                  <option>Light walking</option>
                  <option>Commuting only</option>
                  <option>Outdoor work</option>
                </select>
              </Field>
            </div>
          </fieldset>

          {/* H4: primary action; Fitts: full-width on mobile */}
          <div className="border-t border-gray-200 pt-4">
            <PrimaryButton
              onClick={handleSave}
              className={`w-full md:w-auto ${ageError ? "opacity-40 cursor-not-allowed" : ""}`}
              disabled={ageError}
            >
              Save Profile & View My Advisory
            </PrimaryButton>
            {ageError && (
              <p className="text-xs text-red-600 mt-2">Please fix the errors above before saving.</p>
            )}

            {/* Fitts + H3: Reset is visually separated and requires two taps to confirm.
                A destructive action must never sit beside a primary CTA at equal weight. */}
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
                  <p className="text-xs text-black font-medium">
                    Reset all fields to default values?
                  </p>
                  <div className="flex gap-2">
                    <SecondaryButton onClick={handleResetConfirm} className="flex-1 md:flex-none text-xs">
                      Yes, Reset
                    </SecondaryButton>
                    <PrimaryButton
                      onClick={handleResetCancel}
                      className="flex-1 md:flex-none text-xs"
                    >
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

// ─── Page 5: My Advisory ──────────────────────────────────────────────────────
function MyAdvisory({ onNavigate }: { onNavigate: (p: Page) => void }) {
  return (
    <div>
      <PageHeading title="My Advisory" breadcrumb="Home / My Advisory" />

      {/* Miller: 2 summary cards — compact, within chunk limit */}
      <div className="flex flex-col md:grid md:grid-cols-2 gap-3 mb-3">
        <Card className="flex flex-col items-center justify-center text-center py-5">
          <SectionLabel>Health Risk Level</SectionLabel>
          <div className="text-3xl font-bold text-black my-2">HIGH RISK</div>
          <p className="text-xs text-black">Based on your profile and tomorrow's forecast</p>
        </Card>
        <Card className="flex flex-col items-center justify-center text-center py-5">
          <SectionLabel>Tomorrow's Predicted API</SectionLabel>
          <div className="text-3xl font-bold text-black my-2">118</div>
          {/* H6: visual weight badge for Unhealthy */}
          <StatusBadge status="Unhealthy" />
          <p className="text-xs text-black mt-1">Kuala Lumpur · 4 Sep 2026</p>
        </Card>
      </div>

      {/* Miller: 4 recommendations — within 7±2 */}
      <Card className="mb-3">
        <SectionLabel>Personalised Recommendations</SectionLabel>
        <ul className="mt-2 flex flex-col gap-3" role="list">
          {[
            "Avoid outdoor sports or strenuous workouts; shift exercise to an indoor environment.",
            "Keep quick-relief asthma medication (inhaler) readily accessible throughout the day.",
            "Wear a well-fitted N95/P2 respirator mask if outdoor exposure is unavoidable.",
            "Keep windows closed and run an indoor air purifier, especially during peak afternoon hours.",
          ].map((rec, i) => (
            <li key={i} className="flex gap-3 items-start text-sm text-black">
              <span className="mt-0.5 w-6 h-6 flex-shrink-0 border border-gray-400 bg-gray-100 flex items-center justify-center text-xs font-mono text-black">
                {i + 1}
              </span>
              <span className="leading-relaxed">{rec}</span>
            </li>
          ))}
        </ul>
      </Card>

      {/* H2, H6: "Why" section removes recall burden */}
      <Card className="mb-3 bg-gray-50">
        <SectionLabel>Why you are seeing this advice</SectionLabel>
        <div className="mt-2 flex flex-col md:grid md:grid-cols-3 gap-3 text-sm text-black">
          {[
            {
              label: "Profile",
              text: "Age 42, diagnosed with Asthma. Classified as a sensitive individual requiring elevated caution.",
            },
            {
              label: "Forecast",
              text: "Predicted API of 118 tomorrow places air quality in the Unhealthy range.",
            },
            {
              label: "Planned Activity",
              text: "Exercise or sport is a high-exertion outdoor activity, increasing exposure to airborne pollutants.",
            },
          ].map((item) => (
            <div key={item.label} className="border border-gray-200 bg-white p-3">
              <div className="text-xs font-mono text-black mb-1">{item.label}</div>
              <p>{item.text}</p>
            </div>
          ))}
        </div>
      </Card>

      {/* H3: user control — always able to revise profile */}
      <Card className="bg-white flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <p className="text-sm text-black">Update your health details to refine this advisory.</p>
        {/* H4: secondary action */}
        <SecondaryButton onClick={() => onNavigate("profile")} className="w-full md:w-auto">
          Edit Health Profile
        </SecondaryButton>
      </Card>
    </div>
  );
}

// ─── App Shell ────────────────────────────────────────────────────────────────
export default function App() {
  const [page, setPage] = useState<Page>("air-quality");
  const [pageHistory, setPageHistory] = useState<Page[]>([]);
  const [showOnboarding, setShowOnboarding] = useState(true);
  const [profileSaved, setProfileSaved] = useState(false);
  const [redirectedToProfile, setRedirectedToProfile] = useState(false);

  const navigateTo = (id: Page) => {
    setPageHistory((h) => [...h, page]);
    setPage(id);
  };

  // H1, H3: if advisory is clicked without a saved profile, redirect with notice
  const handleNavClick = (id: Page) => {
    if (id === "advisory" && !profileSaved) {
      setRedirectedToProfile(true);
      navigateTo("profile");
    } else {
      navigateTo(id);
    }
  };

  // Direct nav (within-page CTAs that have their own context) still tracks history
  const handleDirectNav = (id: Page) => {
    navigateTo(id);
  };

  // H3: back button pops the history stack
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
      <header className="bg-brand-header px-4 md:px-6 py-0">
        <div className="max-w-5xl mx-auto flex items-stretch gap-4">
          {/* Brand mark + title */}
          <div className="flex items-center gap-3 py-3 flex-shrink-0">
            <div className="w-8 h-8 border-2 border-white/40 bg-white/20 flex items-center justify-center text-xs font-mono text-white flex-shrink-0">
              API
            </div>
            <h1 className="text-sm md:text-base font-heading font-semibold text-white tracking-tight leading-tight">
              Personal Health Advisory System
            </h1>
          </div>
          {/* Desktop nav — tabs flush with header bottom */}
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

      {/* Mobile nav */}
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
            onNavigate={handleDirectNav}
            onProfileSave={() => setProfileSaved(true)}
            redirected={redirectedToProfile}
            onDismissRedirect={() => setRedirectedToProfile(false)}
          />
        )}
        {page === "advisory" && <MyAdvisory onNavigate={handleDirectNav} />}
      </main>

      <footer className="border-t border-brand-header/20 bg-white py-3">
        <div className="max-w-5xl mx-auto px-4 md:px-6 flex items-center justify-between">
          <p className="text-xs font-mono text-brand-header">© 2026 · Group 5 · COS10022</p>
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
