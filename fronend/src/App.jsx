// frontend/src/App.jsx
import React, { useState } from "react";
import HealthProfileForm from "./components/HealthProfile";
import CurrentAirQuality from "./pages/CurrentAirQuality";
import Historical from "./pages/Historical";
import Forecast from "./pages/Forecast";
import MyAdvisory from "./pages/MyAdvisory";

const NAV_ITEMS = [
  { id: "air-quality", label: "Current Air Quality" },
  { id: "historical", label: "Historical" },
  { id: "forecast", label: "Tomorrow's Forecast" },
  { id: "profile", label: "Health Profile" },
  { id: "advisory", label: "My Advisory" },
];

const ONBOARDING_STEPS = [
  {
    step: 1,
    title: "Select your location and view current AQI",
    body: "Use the Current Air Quality page to choose a benchmark state and review its latest available Air Quality Index (AQI) reading.",
    page: "Current Air Quality",
  },
  {
    step: 2,
    title: "Explore historical air-quality trends using filters",
    body: "The Historical page lets you filter the 2021–2023 EPA dataset by benchmark state and date range, then examine daily or monthly trends.",
    page: "Historical",
  },
  {
    step: 3,
    title: "Review the AQI forecast",
    body: "The Tomorrow's Forecast page presents the available AQI forecast information. Use the Health Profile to receive a personalised advisory.",
    page: "Tomorrow's Forecast",
  },
  {
    step: 4,
    title: "Complete your health profile to receive personalised advice",
    body: "Enter your age, medical condition, and planned activities on the Health Profile page. The system will use this information to generate personalised air-quality recommendations on the My Advisory page.",
    page: "Health Profile",
  },
];

const FORECAST_HOURLY_DATA = [
  { time: "00:00", aqi: 95 }, { time: "01:00", aqi: 92 }, { time: "02:00", aqi: 89 },
  { time: "03:00", aqi: 86 }, { time: "04:00", aqi: 84 }, { time: "05:00", aqi: 86 },
  { time: "06:00", aqi: 91 }, { time: "07:00", aqi: 98 }, { time: "08:00", aqi: 105 },
  { time: "09:00", aqi: 110 }, { time: "10:00", aqi: 114 }, { time: "11:00", aqi: 117 },
  { time: "12:00", aqi: 118 }, { time: "13:00", aqi: 116 }, { time: "14:00", aqi: 113 },
  { time: "15:00", aqi: 110 }, { time: "16:00", aqi: 112 }, { time: "17:00", aqi: 115 },
  { time: "18:00", aqi: 113 }, { time: "19:00", aqi: 108 }, { time: "20:00", aqi: 104 },
  { time: "21:00", aqi: 100 }, { time: "22:00", aqi: 97 }, { time: "23:00", aqi: 95 },
];

// ─── UI Primitives (Preserved Wireframe Design System) ─────────────────────────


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
              AQI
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
          <Forecast
            onNavigate={handleNavClick}
            profileSaved={profileSaved}
            hourlyData={FORECAST_HOURLY_DATA}
          />
        )}
        {page === "profile" && (
          <HealthProfileForm
            onNavigate={navigateTo}
            onProfileSave={() => setProfileSaved(true)}
            onProfileReset={() => {
              setProfileSaved(false);
              setPredictionResult(null);
            }}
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
