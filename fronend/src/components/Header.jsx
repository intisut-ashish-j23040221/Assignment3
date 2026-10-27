import React from "react";

export default function Header({ activeTab, onNavigate, onHome, profileSaved, onOpenTour }) {
  const navItems = [
    { id: "air-quality", label: "Current Air Quality" },
    { id: "historical", label: "Historical" },
    { id: "forecast", label: "Tomorrow's Forecast" },
    { id: "profile", label: "Health Profile" },
    { id: "advisory", label: "My Advisory" },
  ];

  return (
    <header className="bg-brand-header px-4 py-0 shadow-sm md:px-6">
      <div className="mx-auto flex max-w-5xl items-stretch gap-4">
        <button
          type="button"
          onClick={onHome}
          className="flex flex-shrink-0 items-center gap-3 py-3 text-left"
          aria-label="Go to Current Air Quality"
        >
          <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center border-2 border-white/40 bg-white/20 text-xs font-mono text-white">
            AQI
          </span>
          <span className="text-sm font-heading font-semibold leading-tight tracking-tight text-white md:text-base">
            Personal Health Advisory System
          </span>
        </button>

        <nav className="ml-auto hidden items-stretch md:flex" aria-label="Main navigation">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 border-b-2 px-4 text-xs font-medium transition-colors ${
                activeTab === item.id
                  ? "border-brand-cta bg-white/10 text-white"
                  : "border-transparent text-white/70 hover:bg-white/10 hover:text-white"
              }`}
            >
              <span>{item.label}</span>
              {item.id === "advisory" && !profileSaved && activeTab !== item.id && (
                <span className="text-[10px] leading-tight text-white/50">(profile required)</span>
              )}
            </button>
          ))}
          <button
            type="button"
            onClick={onOpenTour}
            className="min-h-[44px] self-center px-3 text-xs text-white underline hover:bg-white/10"
          >
            ? Help / Take Tour
          </button>
        </nav>
      </div>
    </header>
  );
}
