import React from "react";
import {
  Card,
  PageGuideButton,
  PageHeading,
  PrimaryButton,
  SectionLabel,
  StatusBadge,
} from "../components/ui";

const LOCATION_NAMES = {
  california: "California",
  illinois: "Illinois",
  "new-york": "New York",
  texas: "Texas",
};

export default function MyAdvisory({ onNavigate, predictionResult, onOpenPageGuide }) {
  const isExposureScenario =
    predictionResult?.prediction_kind === "user_supplied_aqi_scenario";
  const aqiValue = isExposureScenario
    ? predictionResult.exposure_aqi
    : predictionResult?.estimated_aqi;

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
            Complete your health profile and enter an estimated daily AQI exposure to get
            rule-based air-quality guidance.
          </p>
          <PrimaryButton onClick={() => onNavigate("profile")}>
            Set Up Health Profile
          </PrimaryButton>
        </Card>
      ) : (
        <>
          <div className="mb-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            <Card className="flex flex-col items-center justify-center py-5 text-center">
              <SectionLabel>
                {isExposureScenario ? "Estimated Daily AQI Exposure" : "Historical AQI Estimate"}
              </SectionLabel>
              <div className="my-2 text-4xl font-bold text-black">
                {aqiValue.toFixed(1)}
              </div>
              <StatusBadge status={predictionResult.aqi_category} />
              <p className="mt-2 text-xs text-black">
                {LOCATION_NAMES[predictionResult.location_id] || predictionResult.location_id}
                {isExposureScenario
                  ? " · User-entered scenario"
                  : ` · ${predictionResult.date}`}
              </p>
            </Card>
            <Card className="flex flex-col items-center justify-center py-5 text-center">
              <SectionLabel>Guidance Group</SectionLabel>
              <div className="my-2 text-xl font-semibold text-black">
                {predictionResult.sensitivity_guidance === "sensitive_groups"
                  ? "Sensitive groups"
                  : "General population"}
              </div>
              <p className="text-xs text-black">
                Rule-based guidance category; not a probability or clinical risk score.
              </p>
            </Card>
          </div>

          {predictionResult.model_assessment && (
            <Card className="mb-3">
              <SectionLabel>Assignment 2 model assessment</SectionLabel>
              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="border border-gray-300 p-3">
                  <p className="text-xs font-medium text-gray-700">
                    Model 1 · General-health classification
                  </p>
                  <p className="my-1 text-xl font-semibold text-black">
                    {(predictionResult.model_assessment.health_vulnerability.probability * 100).toFixed(1)}%
                  </p>
                  <p className="text-xs text-gray-700">
                    {predictionResult.model_assessment.health_vulnerability.above_threshold
                      ? "Above"
                      : "Below"}{" "}
                    the model's{" "}
                    {predictionResult.model_assessment.health_vulnerability.threshold.toFixed(2)}{" "}
                    classification threshold.
                  </p>
                </div>
                <div className="border border-gray-300 p-3">
                  <p className="text-xs font-medium text-gray-700">
                    Model 3 · Exposure persona
                  </p>
                  <p className="my-1 text-xl font-semibold text-black">
                    {predictionResult.model_assessment.exposure_persona.zone}
                  </p>
                  <p className="text-xs text-gray-700">
                    Rank {predictionResult.model_assessment.exposure_persona.severity_rank} of 4
                    {" · "}cluster {predictionResult.model_assessment.exposure_persona.cluster_id}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-gray-700">
                Model 1 estimates the training label for self-reported fair/poor general health;
                it does not estimate pollution-caused harm. Model 3 assigns this input to the
                nearest centroid of average-linkage clusters fitted on synthetic profiles. These
                outputs are descriptive and are not diagnoses or clinically validated risk levels.
              </p>
            </Card>
          )}

          <Card className="mb-3">
            <SectionLabel>Recommendations</SectionLabel>
            <ul className="mt-2 flex flex-col gap-3" role="list">
              {predictionResult.recommendations.map((recommendation, index) => (
                <li key={`${index}-${recommendation}`} className="flex items-start gap-3 text-sm text-black">
                  <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center border border-gray-400 bg-gray-100 text-xs font-mono">
                    {index + 1}
                  </span>
                  <span className="leading-relaxed">{recommendation}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="mb-3 bg-gray-50">
            <SectionLabel>How this result was produced</SectionLabel>
            <p className="text-sm leading-relaxed text-black">
              {isExposureScenario
                ? "The AQI value is supplied by you as an exposure scenario; it is not measured or forecast. Recommendations use documented AirNow-based rules and selected health-profile factors. This is educational guidance, not a diagnosis or individual risk score."
                : "The selected historical record is processed by the Assignment 2 AQI regressor. The continuous estimate is kept unchanged; its ceiling is used only to choose the AQI guidance category. Recommendations then follow documented AirNow-based rules. The estimate is historical, not live or a future forecast, and this result is not a diagnosis or individually validated risk prediction."}
            </p>
            {!isExposureScenario && (
              <p className="mt-2 text-xs text-gray-700">
                Model version: {predictionResult.model_version}
              </p>
            )}
          </Card>

          <Card className="mb-3">
            <SectionLabel>Guidance sources</SectionLabel>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {predictionResult.guidance_sources.map((source) => (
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

          <Card className="mb-3 bg-gray-50">
            <SectionLabel>Limitations</SectionLabel>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed text-gray-700">
              {predictionResult.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}
