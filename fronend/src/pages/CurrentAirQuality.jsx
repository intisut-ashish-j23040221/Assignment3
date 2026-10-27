import React, { useEffect, useState } from "react";
import { D3HistoricalTimeline } from "../components/D3Charts";
import { AQIScaleReference, Card, Field, PageHeading, PrimaryButton, SectionLabel, StatusBadge } from "../components/ui";
import { fetchHistoricalAQI } from "../api/client";
import { getAQICategory } from "../utils/aqi";

export default function CurrentAirQuality({ onNavigate, profileSaved }) {
  const handleAdvisory = () => onNavigate(profileSaved ? "advisory" : "profile");
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [location, setLocation] = useState("California");
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setRecords([]);
    setLoadError("");
    fetchHistoricalAQI(location, "2023-12-01", "2023-12-31", 100)
      .then((result) => {
        if (active) setRecords(result);
      })
      .catch((error) => {
        if (active) setLoadError(error.message || "Unable to load EPA observations.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [location]);

  const current = records[records.length - 1];
  const category = current ? getAQICategory(current.daily_aqi) : null;
  const pollutants = [
    { label: "PM2.5", value: current ? `${current.pm25} µg/m³` : "—", name: "Fine Particles", note: "EPA daily observation" },
    { label: "PM10", value: current ? `${current.pm10} µg/m³` : "—", name: "Coarse Particles", note: "EPA daily observation" },
    { label: "O3", value: current ? `${current.o3} ppb` : "—", name: "Ozone", note: "EPA daily observation" },
    { label: "NO2", value: current ? `${current.no2} ppb` : "—", name: "Nitrogen Dioxide", note: "EPA daily observation" },
    { label: "SO2", value: current ? `${current.so2} ppb` : "—", name: "Sulfur Dioxide", note: "EPA daily observation" },
    { label: "CO", value: "Not available", name: "Carbon Monoxide", note: "Not supplied in this dataset" },
  ];

  return (
    <div>
      <PageHeading title="Current Air Quality" breadcrumb="Home / Current Air Quality" />
      <AQIScaleReference />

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
              <option>California</option>
              <option>Texas</option>
              <option>Illinois</option>
              <option>New York</option>
            </select>
          </Field>
          <p className="text-xs text-black font-mono">
            Observations from the 2021–2023 EPA benchmark dataset.
          </p>
        </div>
      </Card>

      {/* Current AQI Value — 1fr 2fr wireframe grid */}
      <div className="flex flex-col md:grid md:gap-4 md:mb-4 gap-3 mb-3" style={{ gridTemplateColumns: "1fr 2fr" }}>
        <Card className="flex flex-col items-center justify-center text-center py-6">
          <SectionLabel>Latest Available AQI</SectionLabel>
          {loading ? (
            <p className="text-xs text-gray-500 font-mono my-5">Loading EPA observations…</p>
          ) : current ? (
            <>
              <div className="text-6xl font-bold text-black my-2">{Math.round(current.daily_aqi)}</div>
              <StatusBadge status={current.aqi_category} />
              <p className="text-xs text-brand-header mt-2">{location} · {current.date}</p>
            </>
          ) : (
            <p className="text-xs text-red-700 my-5">{loadError || "No EPA observations are available."}</p>
          )}
        </Card>

        <Card>
          <SectionLabel>Health Risk Summary</SectionLabel>
          <p className="text-sm text-black mb-4 leading-relaxed">
            {category?.guidance || "Select a benchmark state to review its latest available EPA observation."}
          </p>
          <SectionLabel>Pollutant Breakdown</SectionLabel>
          <div className="grid grid-cols-3 md:grid-cols-6 gap-2 mt-1">
            {pollutants.map((p) => (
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
                      <th className="text-left font-mono font-bold text-brand-header pb-1">Dataset Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pollutants.map((p) => (
                      <tr key={p.label} className="border-b border-gray-200 last:border-0">
                        <td className="py-1 pr-3 font-mono font-semibold text-black">{p.label}</td>
                        <td className="py-1 pr-3 text-black">{p.name}</td>
                        <td className="py-1 text-black">{p.note}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-2 text-xs text-black font-mono">
                  Measurements shown are empirical values from the selected state's latest available dataset record. CO is not included in the supplied CSV.
                </p>
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Pure D3 recent daily observations */}
      <Card className="mb-3">
        <SectionLabel>AQI — Latest EPA Daily Observations</SectionLabel>
        {records.length > 0 ? (
          <D3HistoricalTimeline data={records} height={240} />
        ) : (
          <p className="text-xs text-gray-500 font-mono py-8 text-center">
            {loading ? "Loading observations…" : loadError || "No observations available."}
          </p>
        )}
      </Card>

      <Card className="bg-gray-50">
        <SectionLabel>Quick Recommendation</SectionLabel>
        <p className="text-sm text-black mb-3">
          {category?.guidance || "Review the latest available state-level AQI observation before planning outdoor activity."}
        </p>
        <PrimaryButton onClick={handleAdvisory} className="w-full md:w-auto">
          {profileSaved ? "View My Advisory →" : "Set Up Health Profile for Personalised Advice →"}
        </PrimaryButton>
      </Card>
    </div>
  );
}

// ─── PAGE 2: Historical ───────────────────────────────────────────────────────
