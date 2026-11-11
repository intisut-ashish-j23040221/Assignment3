import React, { useEffect, useState } from "react";
import { submitAqiPrediction } from "../api/client";
import {
  Card,
  Field,
  PageGuideButton,
  PageHeading,
  PrimaryButton,
  SectionLabel,
  StatusBadge,
} from "../components/ui";
import { getAQICategory, getLocalDateString } from "../utils/aqi";

const POLLUTANT_NAMES = {
  pm25: "PM2.5 — Fine Particles",
  pm10: "PM10 — Coarse Particles",
  o3: "Ozone",
  no2: "Nitrogen Dioxide",
  so2: "Sulfur Dioxide",
};

/**
 * Forecast Page
 * Requests tomorrow's AQI projection for the selected benchmark state from FastAPI
 * and displays seasonal historical pollutant context and EPA category guidance.
 */
export default function Forecast({ onNavigate, profileSaved, onOpenPageGuide }) {
  const [location, setLocation] = useState("California");
  const [prediction, setPrediction] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const tomorrow = getLocalDateString(1);
  const handleAdvisory = () => onNavigate(profileSaved ? "advisory" : "profile");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setPrediction(null);
    setError("");
    submitAqiPrediction(location, tomorrow, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setPrediction(result);
      })
      .catch((requestError) => {
        if (requestError.name !== "AbortError") {
          setError(requestError.message || "Unable to load tomorrow's AQI estimate.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [location, tomorrow]);

  const category = prediction ? getAQICategory(prediction.estimated_aqi) : null;

  return (
    <div>
      <PageHeading
        title="Tomorrow's Forecast"
        breadcrumb="Home / Tomorrow's Forecast"
        action={<PageGuideButton onClick={onOpenPageGuide} />}
      />

      <Card className="mb-3" data-tour="forecast-location">
        <SectionLabel>Location</SectionLabel>
        <div className="mt-2">
          <Field label="Select Location">
            <select
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              className="min-h-[44px] w-full border border-gray-400 bg-white px-3 text-sm md:w-48"
            >
              <option>California</option>
              <option>Texas</option>
              <option>Illinois</option>
              <option>New York</option>
            </select>
          </Field>
        </div>
      </Card>

      <Card
        className="mb-3 flex flex-col items-center justify-center py-6 text-center"
        data-tour="forecast-plot"
      >
        <SectionLabel>Model-estimated AQI — {tomorrow}</SectionLabel>
        {loading ? (
          <p className="my-5 text-xs text-gray-500">Running the AQI model…</p>
        ) : prediction ? (
          <>
            <div className="my-2 text-6xl font-bold text-black">
              {prediction.estimated_aqi.toFixed(1)}
            </div>
            <StatusBadge status={category.label} />
            <p className="mt-2 text-xs text-black">
              {location} · AQI regression trained on daily 2021–2026 AQI values
            </p>
          </>
        ) : (
          <p className="my-5 text-sm text-red-700" role="alert">
            {error || "Tomorrow's AQI estimate is unavailable."}
          </p>
        )}
      </Card>

      {prediction && (
        <Card className="mb-3">
          <SectionLabel>Historical Seasonal Pollutant Context</SectionLabel>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs text-black">
              <thead className="bg-gray-100 text-brand-header">
                <tr>
                  <th scope="col" className="border border-gray-300 px-3 py-2">Pollutant</th>
                  <th scope="col" className="border border-gray-300 px-3 py-2">Mean</th>
                  <th scope="col" className="border border-gray-300 px-3 py-2">Maximum</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(prediction.pollutants).map(([key, reading]) => (
                  <tr key={key}>
                    <th scope="row" className="border border-gray-200 px-3 py-2 font-medium">
                      {POLLUTANT_NAMES[key] || key}
                    </th>
                    <td className="border border-gray-200 px-3 py-2">
                      {reading.mean.toFixed(3)} {reading.unit}
                    </td>
                    <td className="border border-gray-200 px-3 py-2">
                      {reading.max.toFixed(3)} {reading.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-gray-700">
            These values are historical averages for the same calendar date. They provide
            pollutant context and are not inputs to the AQI-only regression. The AQI estimate is
            learned from historical AQI values and location/calendar patterns; it is not a live
            reading. Model version: {prediction.model_version}.
          </p>
        </Card>
      )}

      {prediction && (
        <Card className="mb-3">
          <SectionLabel>Health Guidance</SectionLabel>
          <p className="text-sm leading-relaxed text-black">{category.guidance}</p>
        </Card>
      )}

      <Card className="mb-3 bg-gray-50">
        <SectionLabel>What does this mean for me?</SectionLabel>
        <p className="mb-3 text-xs text-black">
          Get guidance using your health profile and the model-predicted AQI.
        </p>
        <PrimaryButton onClick={handleAdvisory} className="w-full md:w-auto">
          {profileSaved ? "View My Advisory →" : "Set Up Health Profile →"}
        </PrimaryButton>
      </Card>
    </div>
  );
}
