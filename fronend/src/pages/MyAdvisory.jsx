import React, { useEffect, useState } from "react";
import { D3RiskMatrixScatter } from "../components/D3Charts";
import { Card, PageGuideButton, PageHeading, PrimaryButton, SectionLabel, SecondaryButton, StatusBadge } from "../components/ui";
import { fetchPopulationDistribution } from "../api/client";

export default function MyAdvisory({ onNavigate, predictionResult, onOpenPageGuide }) {
  const [populationData, setPopulationData] = useState([]);

  useEffect(() => {
    fetchPopulationDistribution(350)
      .then((res) => setPopulationData(res))
      .catch((err) => console.error("Error fetching population data:", err));
  }, []);

  const riskLevel = predictionResult?.predicted_risk_level || "Not evaluated";
  const aqiValue = predictionResult ? Math.round(predictionResult.predicted_aqi) : null;
  const statusBadge = predictionResult?.aqi_category || "Not evaluated";
  const zone = predictionResult?.exposure_zone || {
    zone_name: "Exposure Zone Not Yet Evaluated",
    health_suggestion: "Save your health profile to view the Model 3 exposure-zone result.",
    theme_color: "#294A70",
    badge_bg: "#F3F4F6",
    badge_text: "#294A70",
  };

  const recommendations = predictionResult?.recommendations || [];

  return (
    <div>
      <PageHeading
        title="My Advisory"
        breadcrumb="Home / My Advisory"
        action={<PageGuideButton onClick={onOpenPageGuide} />}
      />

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
          <SectionLabel>Predicted AQI</SectionLabel>
          <div className="text-3xl font-bold text-black my-2">{aqiValue ?? "—"}</div>
          <StatusBadge status={statusBadge} />
          <p className="text-xs text-black mt-1">Model 2 Continuous AQI Regressor</p>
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
          <span className="text-xs font-mono text-red-600 font-bold">★ YOUR POSITION</span>
        </div>
        <D3RiskMatrixScatter
          data={populationData}
          userPoint={{
            p_hat: predictionResult?.calibrated_vulnerability,
            aqi: predictionResult?.predicted_aqi,
          }}
          height={320}
        />
      </Card>

      {/* Berkeley Earth Cigarette Equivalence & WHO AQHI */}
      {predictionResult && (
        <Card className="mb-3 bg-gray-50">
          <SectionLabel>Berkeley Earth Cigarette Equivalence & WHO AQHI</SectionLabel>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 mt-2 text-center">
            <div className="bg-white p-2.5 border border-gray-200">
              <span className="text-[11px] text-gray-500">Berkeley Earth Cigarette Equivalent</span>
              <div className="text-xl font-bold text-brand-header">
                ~{predictionResult.cigarette_equivalent.base_cigs_day} cigs/day
              </div>
            </div>
            <div className="bg-white p-2.5 border border-gray-200">
              <span className="text-[11px] text-gray-500">
                {predictionResult.cigarette_equivalent.is_smoker ? "Smoker-adjusted" : "Non-smoker"} equivalent
              </span>
              <div className="text-xl font-bold text-brand-cta">
                ~{predictionResult.cigarette_equivalent.effective_cigs_day} cigs/day
              </div>
            </div>
            <div className="bg-white p-2.5 border border-gray-200">
              <span className="text-[11px] text-gray-500">WHO AQHI (2021)</span>
              <div className="text-xl font-bold text-brand-secondary">
                {predictionResult.who_aqhi.official_aqhi} / 10
              </div>
            </div>
            <div className="bg-white p-2.5 border border-gray-200">
              <span className="text-[11px] text-gray-500">Excess Mortality</span>
              <div className="text-xl font-bold text-brand-header">
                {predictionResult.who_aqhi.excess_mortality_pct.toFixed(1)}%
              </div>
            </div>
          </div>
          <p className="text-xs text-gray-600 mt-2">
            Annual estimate: {predictionResult.cigarette_equivalent.annual_packs} packs · Tobacco smoker status:{" "}
            {predictionResult.cigarette_equivalent.is_smoker ? "Active smoker" : "Non-smoker"}
          </p>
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
              text: predictionResult
                ? `Predicted AQI of ${aqiValue} places ambient conditions in the ${statusBadge} range.`
                : "No model prediction is available yet.",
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
