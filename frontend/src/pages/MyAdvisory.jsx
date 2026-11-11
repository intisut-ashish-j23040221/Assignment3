import React from "react";
import {
  Card,
  PageGuideButton,
  PageHeading,
  PrimaryButton,
  SectionLabel,
  SecondaryButton,
  StatusBadge,
} from "../components/ui";

const LOCATION_NAMES = {
  california: "California",
  illinois: "Illinois",
  "new-york": "New York",
  texas: "Texas",
};

const ZONE_STYLES = {
  "Green Zone": { color: "#166534", background: "#F0FDF4" },
  "Yellow Zone": { color: "#854D0E", background: "#FEFCE8" },
  "Orange Zone": { color: "#9A3412", background: "#FFF7ED" },
  "Red Zone": { color: "#991B1B", background: "#FEF2F2" },
};

export default function MyAdvisory({ onNavigate, predictionResult, onOpenPageGuide }) {
  const isExposureScenario =
    predictionResult?.prediction_kind === "user_supplied_aqi_scenario";
  const isSeasonalProjection = predictionResult?.data_kind === "seasonal_projection";
  const aqiValue = isExposureScenario
    ? predictionResult.exposure_aqi
    : predictionResult?.estimated_aqi;
  const assessment = predictionResult?.model_assessment;
  const persona = assessment?.exposure_persona;
  const zoneStyle = ZONE_STYLES[persona?.zone] || {
    color: "#294A70",
    background: "#F3F4F6",
  };
  const recommendations = predictionResult?.recommendations || [];
  const sources = predictionResult?.guidance_sources || [];
  const locationName = LOCATION_NAMES[predictionResult?.location_id] ||
    predictionResult?.location_id;

  return (
    <div>
      <PageHeading
        title="My Advisory"
        breadcrumb="Home / My Advisory"
        action={<PageGuideButton onClick={onOpenPageGuide} />}
      />

      {!predictionResult ? (
        <Card>
          <SectionLabel>No advisory has been generated</SectionLabel>
          <p className="mb-4 text-sm text-black">
            Complete your health profile to generate an advisory using the selected location's
            model-predicted AQI.
          </p>
          <PrimaryButton onClick={() => onNavigate("profile")}>
            Set Up Health Profile
          </PrimaryButton>
        </Card>
      ) : (
        <>
          <div className="mb-3 grid grid-cols-1 gap-3 md:grid-cols-2" data-tour="advisory-summary">
            <Card className="flex flex-col items-center justify-center py-5 text-center">
              <SectionLabel>Guidance group</SectionLabel>
              <div className="my-2 text-2xl font-bold text-black">
                {predictionResult.sensitivity_guidance === "sensitive_groups"
                  ? "Sensitive groups"
                  : "General population"}
              </div>
              <p className="text-xs text-black">
                Guidance is tailored using the health details you provided.
              </p>
            </Card>
            <Card className="flex flex-col items-center justify-center py-5 text-center">
              <SectionLabel>
                {isExposureScenario
                  ? "User-entered AQI scenario"
                  : isSeasonalProjection
                    ? "Estimated AQI"
                    : "Predicted AQI"}
              </SectionLabel>
              <div className="my-2 text-3xl font-bold text-black">
                {Number.isFinite(aqiValue) ? aqiValue.toFixed(1) : "—"}
              </div>
              <StatusBadge status={predictionResult.aqi_category} />
              <p className="mt-2 text-xs text-black">
                {locationName}
                {isExposureScenario ? " · User-entered scenario" : ` · ${predictionResult.date}`}
              </p>
            </Card>
          </div>

          <div
            className="mb-3 rounded border-2 p-4"
            style={{ borderColor: zoneStyle.color, backgroundColor: zoneStyle.background }}
            data-tour="advisory-zone"
          >
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <SectionLabel>Your exposure zone</SectionLabel>
              {persona && (
                <span
                  className="rounded px-3 py-1 text-xs font-bold text-white"
                  style={{ backgroundColor: zoneStyle.color }}
                >
                  {persona.zone}
                </span>
              )}
            </div>
            {persona ? (
              <p className="text-sm leading-relaxed" style={{ color: zoneStyle.color }}>
                Review the recommendations below for practical steps based on your profile and
                today&apos;s air-quality category.
              </p>
            ) : (
              <p className="text-sm leading-relaxed" style={{ color: zoneStyle.color }}>
                Review the recommendations below for practical steps based on your profile and
                air-quality category.
              </p>
            )}
          </div>

          <Card className="mb-3" data-tour="advisory-recommendations">
            <SectionLabel>Personalised Recommendations</SectionLabel>
            <ul className="mt-2 flex flex-col gap-3" role="list">
              {recommendations.map((recommendation, index) => (
                <li
                  key={`${index}-${recommendation}`}
                  className="flex items-start gap-3 text-sm text-black"
                >
                  <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center border border-gray-400 bg-gray-100 text-xs font-mono">
                    {index + 1}
                  </span>
                  <span className="leading-relaxed">{recommendation}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="mb-3 bg-gray-50" data-tour="advisory-explanation">
            <SectionLabel>Why you are seeing this advice</SectionLabel>
            <div className="mt-2 grid grid-cols-1 gap-3 text-sm text-black md:grid-cols-3">
              <div className="border border-gray-200 bg-white p-3">
                <div className="mb-1 text-xs font-mono text-black">Your profile</div>
                <p>
                  Your health details help determine which air-quality precautions may be most
                  relevant to you.
                </p>
              </div>
              <div className="border border-gray-200 bg-white p-3">
                <div className="mb-1 text-xs font-mono text-black">Air quality</div>
                <p>
                  {isExposureScenario
                    ? `Your entered AQI scenario is ${aqiValue.toFixed(1)}, in the ${predictionResult.aqi_category} category.`
                    : `The AQI for ${locationName} is ${aqiValue.toFixed(1)}, in the ${predictionResult.aqi_category} category.`}
                </p>
              </div>
              <div className="border border-gray-200 bg-white p-3">
                <div className="mb-1 text-xs font-mono text-black">Your recommendations</div>
                <p>
                  The advice below combines the air-quality category with guidance for your
                  selected group.
                </p>
              </div>
            </div>
          </Card>

          {sources.length > 0 && (
            <Card className="mb-3">
              <SectionLabel>Guidance sources</SectionLabel>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {sources.map((source) => (
                  <li key={source.id}>
                    <a
                      className="text-brand-secondary underline"
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {source.title}
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card className="flex flex-col gap-3 bg-white md:flex-row md:items-center md:justify-between">
            <p className="text-sm text-black">Update your health details to refine this advisory.</p>
            <SecondaryButton onClick={() => onNavigate("profile")} className="w-full md:w-auto">
              Edit Health Profile
            </SecondaryButton>
          </Card>
        </>
      )}
    </div>
  );
}
