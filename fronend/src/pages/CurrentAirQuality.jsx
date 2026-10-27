import React, { useEffect, useState } from "react";
import { D3HistoricalTimeline, D3PollutantBreakdownDonut } from "../components/D3Charts";
import { AQIScaleReference, Card, Field, PageGuideButton, PageHeading, PrimaryButton, SectionLabel, StatusBadge } from "../components/ui";
import { fetchHistoricalAQI } from "../api/client";
import {
  calculateSubIndexNO2,
  calculateSubIndexO3,
  calculateSubIndexPM10,
  calculateSubIndexPM25,
  calculateSubIndexSO2,
  getAQICategory,
} from "../utils/aqi";

export default function CurrentAirQuality({ onNavigate, profileSaved, onOpenPageGuide }) {
  const handleAdvisory = () => onNavigate(profileSaved ? "advisory" : "profile");
  const [methodologyOpen, setMethodologyOpen] = useState(false);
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
  const pollutantSubIndices = current
    ? [
        { label: "PM2.5", concentration: current.pm25, unit: "µg/m³", calculate: calculateSubIndexPM25 },
        { label: "PM10", concentration: current.pm10, unit: "µg/m³", calculate: calculateSubIndexPM10 },
        { label: "O3", concentration: current.o3 == null ? null : Number(current.o3) / 1000, unit: "ppb", calculate: calculateSubIndexO3, displayConcentration: current.o3 },
        { label: "NO2", concentration: current.no2, unit: "ppb", calculate: calculateSubIndexNO2 },
        { label: "SO2", concentration: current.so2, unit: "ppb", calculate: calculateSubIndexSO2 },
      ]
        .filter((pollutant) =>
          pollutant.concentration !== null &&
          pollutant.concentration !== undefined &&
          pollutant.concentration !== "" &&
          Number.isFinite(Number(pollutant.concentration)) &&
          Number(pollutant.concentration) >= 0,
        )
        .map((pollutant) => ({
          label: pollutant.label,
          concentration: pollutant.displayConcentration ?? pollutant.concentration,
          unit: pollutant.unit,
          aqi: pollutant.calculate(Number(pollutant.concentration)),
        }))
    : [];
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
      <PageHeading
        title="Current Air Quality"
        breadcrumb="Home / Current Air Quality"
        action={<PageGuideButton onClick={onOpenPageGuide} />}
      />
      <AQIScaleReference />

      {/* Location + Update */}
      <Card className="mb-3" data-tour="aqi-filters">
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
        <Card className="flex flex-col items-center justify-center text-center py-6" data-tour="aqi-gauge">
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
          <p className="text-sm text-black mb-4 leading-relaxed" data-tour="cdc-advisory">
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
          <div className="mt-4 border-t border-gray-200 pt-3" data-tour="methodology-section">
            <button
              type="button"
              onClick={() => setMethodologyOpen((open) => !open)}
              className="min-h-[44px] text-left text-xs font-semibold text-brand-header hover:underline"
              aria-expanded={methodologyOpen}
            >
              {methodologyOpen ? "▾" : "▸"} How the AQI is Decided (Calculation Methodology)
            </button>
            {methodologyOpen && (
              <div className="mt-2 border border-dashed border-gray-300 bg-gray-50 p-3">
                <ol className="mb-4 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-black">
                  <li>
                    <strong>Convert pollutant concentrations:</strong> Each available pollutant concentration is converted into an AQI sub-index from 0 to 500 using the EPA breakpoint equations.
                  </li>
                  <li>
                    <strong>Convert ozone units:</strong> Ozone (O₃) concentration is converted from ppb to ppm before its AQI sub-index is calculated.
                  </li>
                  <li>
                    <strong>Compare pollutant scores:</strong> The donut compares the AQI sub-index scores of available pollutants. Because each pollutant uses different units and breakpoints, compare AQI scores rather than adding raw concentrations.
                  </li>
                  <li>
                    <strong>Determine the overall daily AQI:</strong> The EPA rule is <strong>Composite AQI = max(Sub-Indices)</strong>. The overall daily AQI is the highest valid pollutant sub-index, not the sum of all pollutant scores; that pollutant is the primary driver.
                  </li>
                </ol>
                <SectionLabel>Pollutant AQI Sub-Index Breakdown</SectionLabel>
                <D3PollutantBreakdownDonut data={pollutantSubIndices} height={280} />
                {pollutantSubIndices.length > 0 && (
                  <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">
                    {pollutantSubIndices.map((pollutant) => {
                      const pollutantCategory = getAQICategory(pollutant.aqi);
                      return (
                        <span key={pollutant.label} className="inline-flex items-center gap-1">
                          <span
                            aria-hidden="true"
                            className="inline-block h-3 w-3 border border-gray-400"
                            style={{ backgroundColor: pollutantCategory.color }}
                          />
                          {pollutant.label}: {pollutant.aqi} ({pollutantCategory.label})
                        </span>
                      );
                    })}
                  </div>
                )}
                <p className="mt-2 text-center text-xs text-gray-500">
                  CO is omitted because it is not supplied in this dataset.
                </p>
              </div>
            )}
          </div>
          <div className="mt-2 border-t border-gray-200 pt-2">
            <button
              type="button"
              onClick={() => setGlossaryOpen((open) => !open)}
              className="min-h-[44px] text-left text-xs font-semibold text-brand-header hover:underline"
              aria-expanded={glossaryOpen}
            >
              {glossaryOpen ? "▾" : "▸"} Pollutant Glossary &amp; EPA Safety Thresholds
            </button>
            {glossaryOpen && (
              <div className="mt-2 border border-dashed border-gray-300 bg-gray-50 p-3">
                <p className="mb-3 text-xs leading-relaxed text-black">
                  PM2.5 particles are 2.5 micrometres or smaller and can penetrate deep into the lungs. PM10 particles are 10 micrometres or smaller and can irritate the respiratory system. Ground-level ozone and the listed gases can also affect breathing and cardiovascular health, especially for sensitive groups.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs text-black">
                    <thead>
                      <tr className="bg-gray-100 text-brand-header">
                        <th scope="col" className="border border-gray-300 px-2 py-2 text-left">Code</th>
                        <th scope="col" className="border border-gray-300 px-2 py-2 text-left">Full Name</th>
                        <th scope="col" className="border border-gray-300 px-2 py-2 text-left">EPA Safety Threshold / Standard</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        ["PM2.5", "Fine Particles", "12.0 µg/m³ (Annual Primary Standard) / 35 µg/m³ (24-Hour Standard)"],
                        ["PM10", "Coarse Particles", "150 µg/m³ (24-Hour Standard; not to be exceeded more than once per year)"],
                        ["O3", "Ground-level Ozone", "0.070 ppm (70 ppb) (8-Hour Standard)"],
                        ["NO2", "Nitrogen Dioxide", "53 ppb (Annual Standard) / 100 ppb (1-Hour Standard)"],
                        ["SO2", "Sulfur Dioxide", "75 ppb (1-Hour Standard)"],
                        ["CO", "Carbon Monoxide", "9 ppm (8-Hour Standard) / 35 ppm (1-Hour Standard)"],
                      ].map(([code, fullName, threshold]) => (
                        <tr key={code} className="border-b border-gray-200 last:border-0">
                          <td className="border border-gray-200 px-2 py-2 font-mono font-semibold">{code}</td>
                          <td className="border border-gray-200 px-2 py-2">{fullName}</td>
                          <td className="border border-gray-200 px-2 py-2">{threshold}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-xs italic text-black">
                  Note: Carbon Monoxide (CO) observations are not included in this current dataset payload.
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
