import React, { useEffect, useMemo, useState } from "react";
import { D3HistoricalTimeline, D3PollutantBreakdownDonut } from "../components/D3Charts";
import { AQIScaleReference, Card, Field, PageGuideButton, PageHeading, PrimaryButton, SectionLabel, StatusBadge } from "../components/ui";
import { fetchHistoricalAQI, submitAqiPrediction } from "../api/client";
import {
  calculateSubIndexNO2,
  calculateSubIndexO3,
  calculateSubIndexPM10,
  calculateSubIndexPM25,
  calculateSubIndexSO2,
  getLocalDateString,
  getAQICategory,
} from "../utils/aqi";

/**
 * CurrentAirQuality Page
 * Displays today's model-estimated AQI for the selected benchmark state,
 * EPA pollutant sub-index comparisons, and a 7-day recent AQI timeline.
 */
export default function CurrentAirQuality({ onNavigate, profileSaved, onOpenPageGuide }) {
  const handleAdvisory = () => onNavigate(profileSaved ? "advisory" : "profile");
  const [methodologyOpen, setMethodologyOpen] = useState(false);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [location, setLocation] = useState("California");
  const [todayPrediction, setTodayPrediction] = useState(null);
  const [records, setRecords] = useState([]);
  const [timelineWarnings, setTimelineWarnings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [predictionError, setPredictionError] = useState("");
  const [timelineError, setTimelineError] = useState("");

  // Fetch today's AQI prediction and the 7-day timeline concurrently; abort in-flight requests on state change.
  useEffect(() => {
    const controller = new AbortController();
    const today = getLocalDateString();
    const recentStart = getLocalDateString(-6);
    setLoading(true);
    setTodayPrediction(null);
    setRecords([]);
    setTimelineWarnings([]);
    setPredictionError("");
    setTimelineError("");
    Promise.allSettled([
      submitAqiPrediction(location, today, controller.signal),
      fetchHistoricalAQI(location, recentStart, today, controller.signal),
    ])
      .then(([predictionResult, historyResult]) => {
        if (controller.signal.aborted) return;
        if (predictionResult.status === "fulfilled") {
          setTodayPrediction(predictionResult.value);
        } else if (predictionResult.reason?.name !== "AbortError") {
          setPredictionError(
            predictionResult.reason?.message || "Today's AQI estimate is unavailable.",
          );
        }
        if (historyResult.status === "fulfilled") {
          setRecords(historyResult.value.items);
          setTimelineWarnings(historyResult.value.warnings);
        } else if (historyResult.reason?.name !== "AbortError") {
          setTimelineError(
            historyResult.reason?.message || "Unable to load recent AQI records.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [location]);

  const current = todayPrediction;
  const isAqiHistoryRegression =
    current?.prediction_kind === "aqi_history_regression";
  const category = current ? getAQICategory(current.estimated_aqi) : null;
  const pollutantSubIndices = useMemo(
    () =>
      current
        ? [
            { label: "PM2.5", ...current.pollutants.pm25, calculate: calculateSubIndexPM25 },
            { label: "PM10", ...current.pollutants.pm10, calculate: calculateSubIndexPM10 },
            { label: "O3", ...current.pollutants.o3, calculate: calculateSubIndexO3 },
            { label: "NO2", ...current.pollutants.no2, calculate: calculateSubIndexNO2 },
            { label: "SO2", ...current.pollutants.so2, calculate: calculateSubIndexSO2 },
          ]
            .filter((pollutant) => Number.isFinite(pollutant.mean) && pollutant.mean >= 0)
            .map((pollutant) => ({
              label: pollutant.label,
              concentration: pollutant.mean,
              unit: pollutant.unit,
              aqi: pollutant.calculate(pollutant.mean),
            }))
        : [],
    [current],
  );
  const pollutants = [
    { label: "PM2.5", reading: current?.pollutants.pm25, name: "Fine Particles" },
    { label: "PM10", reading: current?.pollutants.pm10, name: "Coarse Particles" },
    { label: "O3", reading: current?.pollutants.o3, name: "Ozone" },
    { label: "NO2", reading: current?.pollutants.no2, name: "Nitrogen Dioxide" },
    { label: "SO2", reading: current?.pollutants.so2, name: "Sulfur Dioxide" },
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
          AQI model estimate for {getLocalDateString()} · {location}
          </p>
        </div>
      </Card>

      {/* Current AQI summary */}
      <div className="flex flex-col md:grid md:gap-4 md:mb-4 gap-3 mb-3" style={{ gridTemplateColumns: "1fr 2fr" }}>
        <Card className="flex flex-col items-center justify-center text-center py-6" data-tour="aqi-gauge">
          <SectionLabel>Today's Predicted AQI</SectionLabel>
          {loading ? (
            <p className="text-xs text-gray-500 font-mono my-5">Running the AQI model…</p>
          ) : current ? (
            <>
              <div className="text-6xl font-bold text-black my-2">{current.estimated_aqi.toFixed(1)}</div>
              <StatusBadge status={category.label} />
              <p className="text-xs text-brand-header mt-2">{location} · {current.date}</p>
              <p className="mt-2 text-xs text-gray-600">
                {current.data_kind === "seasonal_projection"
                  ? isAqiHistoryRegression
                    ? "AQI regression trained on daily AQI values from 2021–2026"
                    : `Seasonal estimate · baseline from ${current.baseline_sample_count} matching historical date${current.baseline_sample_count === 1 ? "" : "s"}`
                  : `Historical model estimate · observed AQI ${current.reference_aqi}`}
              </p>
              <p className="mt-1 text-[10px] text-gray-500">
                Model {current.model_version}
              </p>
            </>
          ) : (
            <p className="text-xs text-red-700 my-5">{predictionError || "Today's AQI estimate is unavailable."}</p>
          )}
        </Card>

        <Card>
          <SectionLabel>Health Risk Summary</SectionLabel>
          <p className="text-sm text-black mb-4 leading-relaxed" data-tour="cdc-advisory">
            {category?.guidance || "Select a benchmark state to review its AQI estimate."}
          </p>
          <SectionLabel>
            {current?.data_kind === "seasonal_projection"
              ? "Historical Seasonal Pollutant Context"
              : "Pollutant Breakdown"}
          </SectionLabel>
          <div className="grid grid-cols-3 md:grid-cols-6 gap-2 mt-1">
            {pollutants.map((p) => (
              <div key={p.label} className="border border-gray-300 bg-gray-50 p-2 text-center">
                <div className="text-xs font-mono text-black">{p.label}</div>
                <div className="text-xs font-semibold text-black mt-1">
                  {p.reading
                    ? `${p.reading.mean.toFixed(2)} / ${p.reading.max.toFixed(2)} ${p.reading.unit}`
                    : p.value}
                </div>
                {p.reading && <div className="mt-1 text-[10px] text-gray-600">mean / max</div>}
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
                    <strong>Illustrative comparison only:</strong> The values below apply reference breakpoint equations to the model's daily mean pollutant profile. They do not determine the regressor's AQI estimate.
                  </li>
                  <li>
                    <strong>Use source units:</strong> Each concentration is displayed and calculated using the unit supplied by the dataset.
                  </li>
                  <li>
                    <strong>Compare pollutant scores:</strong> The donut compares the AQI sub-index scores of available pollutants. Because each pollutant uses different units and breakpoints, compare AQI scores rather than adding raw concentrations.
                  </li>
                  <li>
                    <strong>Model estimate:</strong>{" "}
                    {isAqiHistoryRegression
                      ? "The overall AQI shown above comes from a regression trained directly on daily AQI values from 2021–2026, using location and calendar patterns. The pollutant values shown here are historical context and are not inputs to this estimate."
                      : "The overall AQI shown above comes from the trained regression model. For dates after 2023, pollutant inputs are the average measurements for that calendar day in the historical dataset."}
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
                  Reference calculations use means only and are not official pollutant sub-indices.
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

      {/* Recent actual and projected daily AQI */}
      <Card className="mb-3">
        <SectionLabel>AQI — Recent 7 Days</SectionLabel>
        {records.length > 0 ? (
          <D3HistoricalTimeline data={records} height={240} />
        ) : (
          <p className="text-xs text-gray-500 font-mono py-8 text-center">
            {loading ? "Loading AQI estimates…" : timelineError || "No recent AQI estimates available."}
          </p>
        )}
        {timelineWarnings.length > 0 && (
          <p className="mt-2 text-xs text-amber-800" role="status">
            {timelineWarnings.join(" ")}
          </p>
        )}
      </Card>

      <Card className="bg-gray-50">
        <SectionLabel>Quick Recommendation</SectionLabel>
        <p className="text-sm text-black mb-3">
          {category?.guidance || "Review the state-level AQI estimate before planning outdoor activity."}
        </p>
        <PrimaryButton onClick={handleAdvisory} className="w-full md:w-auto">
          {profileSaved ? "View My Advisory →" : "Set Up Health Profile →"}
        </PrimaryButton>
      </Card>
    </div>
  );
}

// ─── PAGE 2: Historical ───────────────────────────────────────────────────────
