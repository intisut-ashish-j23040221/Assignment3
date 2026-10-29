// frontend/src/App.jsx
import React, { useEffect, useState } from "react";
import HealthProfileForm from "./components/HealthProfile";
import Header from "./components/Header";
import OnboardingModal from "./components/OnboardingModal";
import PageGuideTour from "./components/PageGuideTour";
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
    title: "Select a location and view current air quality",
    body: "Choose a benchmark state to review its latest available record in the processed 2021–2023 historical dataset. This is not a live reading.",
    page: "Current Air Quality",
  },
  {
    step: 2,
    title: "Explore historical air-quality trends using filters",
    body: "The Historical page lets you filter the 2021–2023 processed dataset by benchmark state and date range, then examine daily or monthly AQI trends.",
    page: "Historical",
  },
  {
    step: 3,
    title: "Review tomorrow's forecast",
    body: "Review the illustrative AQI profile on the Tomorrow's Forecast page. It is an example, not a live or state-specific forecast.",
    page: "Tomorrow's Forecast",
  },
  {
    step: 4,
    title: "Complete your health profile",
    body: "Enter your age, biological sex, BMI, health conditions, benchmark state, and estimated daily AQI exposure to receive rule-based air-quality guidance. Profile details are used for that request only and are not saved.",
    page: "Health Profile",
  },
  {
    step: 5,
    title: "Page Guide & Interactive Feature Tours",
    body: "Need help exploring a specific page? Look for the blue 'Page Guide' (?) button at the top of any page to trigger an interactive walkthrough highlighting that section's key filters, charts, and tables.",
    page: "Any page",
  },
];

const PAGE_TOUR_STEPS = {
  "air-quality": [
    { step: 1, title: "Benchmark State Selector", body: "Choose one of the benchmark states to load its latest available historical record.", page: "Current Air Quality", target: '[data-tour="aqi-filters"]', placement: "bottom" },
    { step: 2, title: "AQI Gauge", body: "Read the latest available dataset AQI and category. This is not a live reading.", page: "Current Air Quality", target: '[data-tour="aqi-gauge"]', placement: "right" },
    { step: 3, title: "Pollutant Breakdown", body: "Compare mean concentrations using the units supplied by the dataset. Derived sub-indices are illustrative only and do not replace the stored AQI.", page: "Current Air Quality", target: '[data-tour="methodology-section"]', placement: "top" },
    { step: 4, title: "AQI Guidance", body: "Review general guidance for the displayed AQI category. It is not a personal clinical risk score.", page: "Current Air Quality", target: '[data-tour="cdc-advisory"]', placement: "left" },
  ],
  historical: [
    { step: 1, title: "Date & Benchmark Controls", body: "Choose benchmark states and a date range to filter the 2021–2023 processed historical records.", page: "Historical", target: '[data-tour="historical-filters"]', placement: "bottom" },
    { step: 2, title: "Daily AQI Heatmap", body: "The responsive calendar shows daily readings; combined-state dates use the maximum AQI and missing dates remain empty.", page: "Historical", target: '[data-tour="daily-heatmap"]', placement: "top" },
    { step: 3, title: "Synchronized Historical Table", body: "Click a calendar date, or focus a cell and press Enter or Space, to filter the records below to that date.", page: "Historical", target: '[data-tour="historical-table"]', placement: "top" },
  ],
  forecast: [
    { step: 1, title: "Illustrative AQI profile", body: "The chart and value are illustrative and are not a live or state-specific forecast.", page: "Tomorrow's Forecast", target: '[data-tour="forecast-plot"]', placement: "top" },
  ],
  profile: [
    { step: 1, title: "Health profile", body: "Provide age, biological sex, BMI, health conditions, and an estimated daily AQI exposure for the scenario. The service uses these inputs only for this request.", page: "Health Profile", target: '[data-tour="sensitivity-form"]', placement: "top" },
  ],
  advisory: [
    { step: 1, title: "Health profile", body: "Review the profile values and estimated AQI exposure used for this rule-based advisory.", page: "Health Profile", target: '[data-tour="sensitivity-form"]', placement: "top" },
  ],
};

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

// ─── APP SHELL ─────────────────────────────────────────────────────────────────

export default function App() {
  const [page, setPage] = useState("air-quality");
  const [pageHistory, setPageHistory] = useState([]);
  const [onboarding, setOnboarding] = useState(null);
  const [pageGuide, setPageGuide] = useState(null);
  const [profileSaved, setProfileSaved] = useState(false);
  const [redirectedToProfile, setRedirectedToProfile] = useState(false);
  const [predictionResult, setPredictionResult] = useState(null);

  useEffect(() => {
    try {
      if (localStorage.getItem("hasSeenOnboarding") == null) {
        setOnboarding({ mode: "global" });
      }
    } catch (error) {
      console.error("Unable to read onboarding preference from localStorage:", error);
    }
  }, []);

  const navigateTo = (id) => {
    setPageGuide(null);
    setPageHistory((h) => [...h, page]);
    setPage(id);
  };

  const handleNavClick = (id) => {
    setPageGuide(null);
    if (id === "advisory" && !profileSaved) {
      setRedirectedToProfile(true);
      navigateTo("profile");
    } else {
      navigateTo(id);
    }
  };

  const handleBack = () => {
    setPageGuide(null);
    setPageHistory((h) => {
      const prev = h[h.length - 1];
      if (prev !== undefined) setPage(prev);
      return h.slice(0, -1);
    });
  };

  const closeOnboarding = () => {
    if (onboarding?.mode === "global") {
      try {
        localStorage.setItem("hasSeenOnboarding", "true");
      } catch (error) {
        console.error("Unable to save onboarding preference to localStorage:", error);
      }
    }
    setOnboarding(null);
  };

  const openGlobalTour = () => {
    setPageGuide(null);
    setOnboarding({ mode: "global" });
  };
  const openPageTour = (activePage) => {
    if (activePage === "advisory") {
      setPageHistory((history) => [...history, page]);
      setPage("profile");
    }
    setPageGuide({ activePage });
  };

  return (
    <div className="min-h-full flex flex-col bg-white font-body">
      {onboarding && (
        <OnboardingModal
          key="global-overview"
          mode="global"
          steps={ONBOARDING_STEPS}
          onClose={closeOnboarding}
        />
      )}
      {pageGuide && (
        <PageGuideTour
          key={pageGuide.activePage}
          steps={PAGE_TOUR_STEPS[pageGuide.activePage] || []}
          onClose={() => setPageGuide(null)}
        />
      )}

      <Header
        activeTab={page}
        onNavigate={handleNavClick}
        onHome={() => {
          setPageGuide(null);
          setPage("air-quality");
        }}
        profileSaved={profileSaved}
      />

      {/* Mobile Nav */}
      <MobileNav
        page={page}
        onNavigate={handleNavClick}
        onBack={handleBack}
        canGoBack={pageHistory.length > 0}
        onOpenGuide={openGlobalTour}
        profileSaved={profileSaved}
      />

      {/* Page Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 md:px-6 py-4 md:py-6">
        {page === "air-quality" && (
          <CurrentAirQuality
            onNavigate={handleNavClick}
            profileSaved={profileSaved}
            onOpenPageGuide={() => openPageTour("air-quality")}
          />
        )}
        {page === "historical" && <Historical onOpenPageGuide={() => openPageTour("historical")} />}
        {page === "forecast" && (
          <Forecast
            onNavigate={handleNavClick}
            profileSaved={profileSaved}
            hourlyData={FORECAST_HOURLY_DATA}
            onOpenPageGuide={() => openPageTour("forecast")}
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
            onOpenPageGuide={() => openPageTour("profile")}
          />
        )}
        {page === "advisory" && (
          <MyAdvisory
            onNavigate={navigateTo}
            predictionResult={predictionResult}
            onOpenPageGuide={() => openPageTour("advisory")}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-brand-header/20 bg-white py-3">
        <div className="max-w-5xl mx-auto px-4 md:px-6 flex items-center justify-between">
          <p className="text-xs font-mono text-brand-header">© 2026 · Group 5 · COS30049</p>
          <button
            onClick={openGlobalTour}
            className="text-xs text-brand-secondary underline hover:text-brand-header min-h-[44px] flex items-center"
          >
            ? Help / Introduction
          </button>
        </div>
      </footer>
    </div>
  );
}
