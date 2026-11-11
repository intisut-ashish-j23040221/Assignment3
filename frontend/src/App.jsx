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
    body: "Choose a benchmark state to see today's AQI-history regression estimate and recent daily values. The estimate uses available 2021–2026 AQI values and calendar/location patterns.",
    page: "Current Air Quality",
  },
  {
    step: 2,
    title: "Explore historical air-quality trends using filters",
    body: "The Historical page shows actual dataset records through each state's latest available date, followed by AQI-history regression projections.",
    page: "Historical",
  },
  {
    step: 3,
    title: "Review tomorrow's forecast",
    body: "Review tomorrow's AQI-only regression estimate, trained from daily AQI values recorded during 2021–2026. It does not use current pollutant or weather readings.",
    page: "Tomorrow's Forecast",
  },
  {
    step: 4,
    title: "Complete your health profile",
    body: "Enter your age, biological sex, BMI, and health conditions, then choose a benchmark state and today or tomorrow. AQI is predicted automatically and passed through all three models to generate guidance. Profile details are used for that request only and are not saved.",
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
    { step: 1, title: "Benchmark State Selector", body: "Choose one of the benchmark states to estimate today's AQI from historical AQI values and calendar/location patterns.", page: "Current Air Quality", target: '[data-tour="aqi-filters"]', placement: "bottom" },
    { step: 2, title: "AQI Estimate", body: "Read the regression model's continuous AQI estimate and category. Historical pollutant context is not used as a live reading.", page: "Current Air Quality", target: '[data-tour="aqi-gauge"]', placement: "right" },
    { step: 3, title: "Pollutant Breakdown", body: "Review historical pollutant context and illustrative reference sub-indices. These values do not determine the AQI-history regression estimate.", page: "Current Air Quality", target: '[data-tour="methodology-section"]', placement: "top" },
    { step: 4, title: "AQI Guidance", body: "Review general guidance for the displayed AQI category. It is not a personal clinical risk score.", page: "Current Air Quality", target: '[data-tour="cdc-advisory"]', placement: "left" },
  ],
  historical: [
    { step: 1, title: "Date & Benchmark Controls", body: "Filter actual dataset values through each state's latest date and AQI-history regression projections after coverage.", page: "Historical", target: '[data-tour="historical-filters"]', placement: "bottom" },
    { step: 2, title: "Daily AQI Heatmap", body: "The heatmap covers observed and projected AQI values. Combined-state dates use the maximum state AQI.", page: "Historical", target: '[data-tour="daily-heatmap"]', placement: "top" },
    { step: 3, title: "Historical and Projected Table", body: "Click a calendar date to inspect AQI, historical pollutant context, and whether each row is observed or projected.", page: "Historical", target: '[data-tour="historical-table"]', placement: "top" },
  ],
  forecast: [
    { step: 1, title: "Choose a location", body: "Select one of the benchmark states to view its estimate for tomorrow.", page: "Tomorrow's Forecast", target: '[data-tour="forecast-location"]', placement: "bottom" },
    { step: 2, title: "Tomorrow's AQI estimate", body: "An AQI-only regression estimates tomorrow's value from 2021–2026 daily AQI values, location, and calendar patterns. It does not use current pollutant or weather readings.", page: "Tomorrow's Forecast", target: '[data-tour="forecast-plot"]', placement: "top" },
  ],
  profile: [
    { step: 1, title: "Personal details", body: "Enter your age, biological sex, and BMI. BMI is converted to the obesity indicator used by the advisory.", page: "Health Profile", target: '[data-tour="profile-demographics"]', placement: "right" },
    { step: 2, title: "Health factors", body: "Select any listed conditions or current smoking status that apply. These details are used for this advisory request and are not saved.", page: "Health Profile", target: '[data-tour="profile-health-factors"]', placement: "right" },
    { step: 3, title: "Choose location and date", body: "Select a benchmark state and whether to estimate AQI for today or tomorrow. The AQI estimate updates automatically when either selection changes.", page: "Health Profile", target: '[data-tour="profile-aqi-selection"]', placement: "left" },
    { step: 4, title: "Generate your advisory", body: "Once the required profile details and AQI estimate are ready, choose this button to generate your personalized guidance.", page: "Health Profile", target: '[data-tour="profile-submit"]', placement: "top" },
  ],
  advisory: [
    { step: 1, title: "AQI and guidance group", body: "Review the AQI category and the guidance group used to tailor the recommendations.", page: "My Advisory", target: '[data-tour="advisory-summary"]', placement: "bottom" },
    { step: 2, title: "Exposure zone", body: "This zone summarizes the model's assigned exposure persona. Use the recommendations below for practical guidance.", page: "My Advisory", target: '[data-tour="advisory-zone"]', placement: "bottom" },
    { step: 3, title: "Personalised recommendations", body: "Read the practical steps suggested for your guidance group and AQI category.", page: "My Advisory", target: '[data-tour="advisory-recommendations"]', placement: "top" },
    { step: 4, title: "Why you are seeing this advice", body: "See how your profile, the AQI category, and the recommendations connect.", page: "My Advisory", target: '[data-tour="advisory-explanation"]', placement: "top" },
  ],
};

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

const VALID_PAGES = new Set(NAV_ITEMS.map((item) => item.id));

function getInitialPageFromHash() {
  if (typeof window === "undefined") return "air-quality";
  const rawHash = window.location.hash.replace(/^#\/?/, "");
  // Never start directly on "advisory" before a profile has been submitted in this session
  if (rawHash && VALID_PAGES.has(rawHash) && rawHash !== "advisory") {
    return rawHash;
  }
  return "air-quality";
}

export default function App() {
  const [page, setPage] = useState(getInitialPageFromHash);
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

  // Synchronize current page with URL hash and browser Back/Forward navigation
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const targetHash = `#${page}`;
    if (window.location.hash !== targetHash) {
      window.history.pushState(null, "", targetHash);
    }
    const handleHashChange = () => {
      const next = window.location.hash.replace(/^#\/?/, "");
      if (!VALID_PAGES.has(next)) return;
      if (next === "advisory" && !profileSaved) {
        setRedirectedToProfile(true);
        setPage("profile");
        window.history.replaceState(null, "", "#profile");
      } else {
        setPageGuide(null);
        setPage(next);
      }
    };
    window.addEventListener("popstate", handleHashChange);
    return () => window.removeEventListener("popstate", handleHashChange);
  }, [page, profileSaved]);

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
