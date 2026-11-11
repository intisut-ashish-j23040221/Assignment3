// frontend/src/components/HealthProfile.jsx
import React, { useState, useEffect } from "react";
import { submitAdvisoryRequest, submitAqiPrediction } from "../api/client";
import { getAQICategory, getLocalDateString } from "../utils/aqi";
import { PageGuideButton } from "./ui";

// Nielsen H4 & Brand tokens:
// Primary CTA: Bright Orange (#F4A022) with black text
// Secondary: Deep Blue (#2E4A9B) or Steel Blue (#294A70)
function PrimaryButton({ onClick, children, className = "", disabled = false }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`bg-[#F4A022] border border-[#F4A022] text-black text-sm px-5 min-h-[44px] font-semibold hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed ${className}`}
    >
      {children}
    </button>
  );
}

function SecondaryButton({ onClick, children, className = "" }) {
  return (
    <button
      onClick={onClick}
      className={`bg-[#2E4A9B] border border-[#2E4A9B] text-white text-sm px-4 min-h-[44px] font-medium hover:opacity-90 transition-opacity ${className}`}
    >
      {children}
    </button>
  );
}

function Field({ label, hint, children }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="block text-xs text-[#294A70] font-medium">{label}</label>
      {children}
      {hint && <span className="text-xs text-black font-mono">{hint}</span>}
    </div>
  );
}

function Card({ children, className = "", ...props }) {
  return (
    <div className={`border border-gray-300 bg-white p-4 ${className}`} {...props}>
      {children}
    </div>
  );
}

function StatusNotice({ type, message, onDismiss }) {
  return (
    <div
      className={`flex items-start justify-between gap-3 border-l-4 px-4 py-3 mb-4 text-sm ${
        type === "success"
          ? "border-l-[#F4A022] bg-[#F4A022]/10 text-black"
          : "border-l-[#2E4A9B] bg-[#2E4A9B]/10 text-[#294A70]"
      }`}
      role="status"
    >
      <span>{type === "success" ? "✓ " : "ℹ "}{message}</span>
      {onDismiss && (
        <button
          onClick={onDismiss}
          className="text-xs text-black hover:text-black flex-shrink-0 min-h-[24px] min-w-[24px] flex items-center justify-center"
          aria-label="Dismiss notice"
        >
          ✕
        </button>
      )}
    </div>
  );
}

export default function HealthProfile({
  onNavigate,
  onProfileSave,
  onProfileReset,
  redirected,
  onDismissRedirect,
  setPredictionResult,
  onOpenPageGuide,
}) {
  const [advisoryReady, setAdvisoryReady] = useState(false);
  const [countdown, setCountdown] = useState(3);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState("");
  const [formSubmitted, setFormSubmitted] = useState(false);
  const [aqiPrediction, setAqiPrediction] = useState(null);
  const [predictionLoading, setPredictionLoading] = useState(true);
  const [predictionError, setPredictionError] = useState("");

  const [age, setAge] = useState("");
  const [ageTouched, setAgeTouched] = useState(false);
  const [isFemale, setIsFemale] = useState("");
  const [bmi, setBmi] = useState("");
  const [bmiTouched, setBmiTouched] = useState(false);

  // Comorbidities Checklist (multi-select)
  const [hasAsthma, setHasAsthma] = useState(false);
  const [hasCopd, setHasCopd] = useState(false);
  const [hasHypertension, setHasHypertension] = useState(false);
  const [hasHeartDisease, setHasHeartDisease] = useState(false);
  const [hasDiabetes, setHasDiabetes] = useState(false);
  const [isSmoker, setIsSmoker] = useState(false);

  const [state, setState] = useState("California");
  const [predictionDay, setPredictionDay] = useState("today");
  const predictionDate = getLocalDateString(predictionDay === "tomorrow" ? 1 : 0);

  // Nielsen H3: User Control & Freedom (2-step reset confirmation)
  const [resetPending, setResetPending] = useState(false);

  const ageNum = Number(age);
  const ageError = !Number.isInteger(ageNum) || ageNum < 18 || ageNum > 85;
  const isFemaleError = isFemale !== "0" && isFemale !== "1";
  const bmiNum = Number(bmi);
  const bmiError = !Number.isFinite(bmiNum) || bmiNum < 10 || bmiNum > 70;
  const isObese = Number.isFinite(bmiNum) && bmiNum >= 30;
  const hasFormErrors = ageError || isFemaleError || bmiError;
  const predictedCategory = aqiPrediction
    ? getAQICategory(aqiPrediction.estimated_aqi)
    : null;

  useEffect(() => {
    const controller = new AbortController();
    setPredictionLoading(true);
    setAqiPrediction(null);
    setPredictionError("");
    submitAqiPrediction(state, predictionDate, controller.signal)
      .then(setAqiPrediction)
      .catch((error) => {
        if (error.name !== "AbortError") {
          setPredictionError(error.message || "Unable to estimate AQI for this selection.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setPredictionLoading(false);
      });
    return () => controller.abort();
  }, [state, predictionDate]);

  const handleSave = async () => {
    setFormSubmitted(true);
    setAgeTouched(true);
    setBmiTouched(true);
    if (hasFormErrors || !aqiPrediction) return;

    setLoading(true);
    setApiError("");
    setAdvisoryReady(false);
    if (setPredictionResult) setPredictionResult(null);

    try {
      const profile = {
        age_years: ageNum,
        is_female: isFemale === "1",
        is_obese: isObese,
        has_asthma: hasAsthma,
        has_copd: hasCopd,
        has_heart_disease: hasHeartDisease,
        has_hypertension: hasHypertension,
        has_diabetes: hasDiabetes,
        is_current_smoker: isSmoker,
      };

      const result = await submitAdvisoryRequest(state, predictionDate, profile);
      if (setPredictionResult) {
        setPredictionResult(result);
      }

      setAdvisoryReady(true);
      if (onProfileSave) onProfileSave();
      setCountdown(3);
    } catch (err) {
      setApiError(err.message || "Unable to generate your advisory.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!advisoryReady) return;
    if (countdown <= 0) {
      onNavigate("advisory");
      return;
    }
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [advisoryReady, countdown, onNavigate]);

  const handleResetRequest = () => setResetPending(true);
  const handleResetConfirm = () => {
    setAge("");
    setAgeTouched(false);
    setIsFemale("");
    setBmi("");
    setBmiTouched(false);
    setFormSubmitted(false);
    setHasAsthma(false);
    setHasCopd(false);
    setHasHypertension(false);
    setHasHeartDisease(false);
    setHasDiabetes(false);
    setIsSmoker(false);
    setState("California");
    setPredictionDay("today");
    setResetPending(false);
    setAdvisoryReady(false);
    if (onProfileReset) onProfileReset();
  };
  const handleResetCancel = () => setResetPending(false);

  return (
    <div>
      {/* Page Heading */}
      <div className="mb-5 flex items-end justify-between gap-3 border-b-2 border-[#294A70]/20 pb-4">
        <div className="min-w-0">
        <p className="mb-1 truncate text-xs font-mono text-black">Home / Health Profile</p>
        <h2 className="text-lg font-heading font-semibold text-[#294A70]">Health Profile</h2>
        </div>
        <PageGuideButton onClick={onOpenPageGuide} />
      </div>

      {redirected && (
        <StatusNotice
          type="info"
          message="Please complete your health profile to receive personalised air-quality advice."
          onDismiss={onDismissRedirect}
        />
      )}

      {apiError && (
        <div className="mb-4 p-3 bg-red-100 border border-red-300 text-red-700 text-xs font-mono">
          ⚠️ {apiError}
        </div>
      )}

      {advisoryReady && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white border-2 border-[#294A70] w-full max-w-sm mx-4 p-6 text-center shadow-xl">
            <div className="w-12 h-12 rounded-full bg-green-100 border-2 border-green-500 flex items-center justify-center mx-auto mb-4">
              <span className="text-green-600 text-xl font-bold">✓</span>
            </div>
            <h2 className="font-heading font-semibold text-[#294A70] text-base mb-1">
              Advisory Ready
            </h2>
            <p className="text-sm text-black mb-4">
              Your profile is not saved. Opening My Advisory in{" "}
              <span className="font-semibold text-[#294A70]">{countdown}</span> second
              {countdown !== 1 ? "s" : ""}…
            </p>
            <button
              onClick={() => setCountdown(0)}
              className="bg-[#F4A022] text-black text-sm font-semibold px-5 min-h-[44px] hover:opacity-90 transition-opacity border border-[#F4A022]"
            >
              Go Now →
            </button>
          </div>
        </div>
      )}

      <Card className="mb-4 bg-gray-50">
        <p className="text-sm text-black">
          Enter your health profile and choose a state and day. AQI is predicted automatically, then the regression, classification, and clustering models are used together to prepare your advisory. BMI is converted to the obesity flag expected by Model 1. Your profile is used for this request only and is not saved.
        </p>
      </Card>

      {/* Health profile fields */}
      <Card data-tour="sensitivity-form">
        <div className="flex flex-col gap-6">

          {/* Group 1: Personal           Demographics (CDC NHIS Microdata Cohort) */}
          <fieldset data-tour="profile-demographics">
            <legend className="text-xs font-mono text-[#294A70] uppercase tracking-widest border-b-2 border-[#294A70]/20 w-full pb-1 mb-4">
              Personal demographics
            </legend>
            <div className="flex flex-col gap-4">
              <Field label="Age" hint="Enter a whole number from 18 to 85">
                <input
                  type="number"
                  value={age}
                  onChange={(e) => {
                    setAge(e.target.value);
                  }}
                  onBlur={() => setAgeTouched(true)}
                  min={18}
                  max={85}
                  step={1}
                  placeholder="e.g. 42"
                  className={`border text-sm px-3 w-full md:w-36 font-mono min-h-[44px] ${
                    ageTouched && ageError ? "border-red-500 bg-red-50" : "border-gray-400"
                  }`}
                />
                {ageTouched && ageError && (
                  <span className="text-xs text-red-600 font-medium">
                    Please enter a whole-number age between 18 and 85.
                  </span>
                )}
              </Field>

              <Field label="Biological Sex">
                <select
                  value={isFemale}
                  onChange={(e) => setIsFemale(e.target.value)}
                  className="border border-gray-400 text-sm px-3 bg-white w-full md:w-36 min-h-[44px]"
                >
                  <option value="">Select</option>
                  <option value="0">Male</option>
                  <option value="1">Female</option>
                </select>
                {formSubmitted && isFemaleError && (
                  <span className="text-xs text-red-600 font-medium">
                    Select an option before submitting.
                  </span>
                )}
              </Field>

              <Field label="BMI Index" hint="Body Mass Index between 10.0 and 70.0">
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    value={bmi}
                    onChange={(e) => {
                      setBmi(e.target.value);
                      setBmiTouched(true);
                    }}
                    onBlur={() => setBmiTouched(true)}
                    min={10}
                    max={70}
                    step="0.1"
                    placeholder="e.g. 24.5"
                    className={`border text-sm px-3 w-full md:w-36 font-mono min-h-[44px] ${
                      bmiTouched && bmiError ? "border-red-500 bg-red-50" : "border-gray-400"
                    }`}
                  />
                  {isObese && (
                    <span className="border border-amber-300 bg-amber-100 px-2.5 py-1 text-xs font-mono font-semibold text-amber-900">
                      Obese (≥30)
                    </span>
                  )}
                </div>
                {bmiTouched && bmiError && (
                  <span className="text-xs text-red-600 font-medium">
                    Please enter a BMI value between 10.0 and 70.0.
                  </span>
                )}
              </Field>
            </div>
          </fieldset>

          {/* Group 2: Clinical Conditions & Tobacco (Comorbidities Checklist) */}
          <fieldset data-tour="profile-health-factors">
            <legend className="text-xs font-mono text-[#294A70] uppercase tracking-widest border-b-2 border-[#294A70]/20 w-full pb-1 mb-4">
              Chronic Clinical Conditions & Tobacco Use (Check all that apply)
            </legend>
            <p className="text-xs text-black mb-3">
              Select the conditions that apply. The guidance rules use only supported sensitivity factors; other fields are not converted into a risk score.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-gray-50 border border-gray-300 p-3.5">
              <label className="flex items-center gap-2.5 text-xs text-black cursor-pointer min-h-[32px]">
                <input
                  type="checkbox"
                  checked={hasAsthma}
                  onChange={(e) => setHasAsthma(e.target.checked)}
                  className="w-4 h-4 text-[#294A70] border-gray-400 rounded"
                />
                <span className="font-medium">Active Asthma</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs text-black cursor-pointer min-h-[32px]">
                <input
                  type="checkbox"
                  checked={hasCopd}
                  onChange={(e) => setHasCopd(e.target.checked)}
                  className="w-4 h-4 text-[#294A70] border-gray-400 rounded"
                />
                <span className="font-medium">Diagnosed COPD/Emphysema</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs text-black cursor-pointer min-h-[32px]">
                <input
                  type="checkbox"
                  checked={hasHypertension}
                  onChange={(e) => setHasHypertension(e.target.checked)}
                  className="w-4 h-4 text-[#294A70] border-gray-400 rounded"
                />
                <span className="font-medium">Hypertension (High Blood Pressure)</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs text-black cursor-pointer min-h-[32px]">
                <input
                  type="checkbox"
                  checked={hasHeartDisease}
                  onChange={(e) => setHasHeartDisease(e.target.checked)}
                  className="w-4 h-4 text-[#294A70] border-gray-400 rounded"
                />
                <span className="font-medium">Coronary Heart Disease/MI</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs text-black cursor-pointer min-h-[32px]">
                <input
                  type="checkbox"
                  checked={hasDiabetes}
                  onChange={(e) => setHasDiabetes(e.target.checked)}
                  className="w-4 h-4 text-[#294A70] border-gray-400 rounded"
                />
                <span className="font-medium">Diabetes</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs text-black cursor-pointer min-h-[32px]">
                <input
                  type="checkbox"
                  checked={isSmoker}
                  onChange={(e) => setIsSmoker(e.target.checked)}
                  className="w-4 h-4 text-[#294A70] border-gray-400 rounded"
                />
                <span className="font-medium text-red-900">Active Tobacco Smoker</span>
              </label>
            </div>
          </fieldset>

          {/* Group 3: Predicted AQI */}
          <fieldset data-tour="profile-aqi-selection">
            <legend className="text-xs font-mono text-[#294A70] uppercase tracking-widest border-b-2 border-[#294A70]/20 w-full pb-1 mb-4">
              Predicted Air Quality & Benchmark State
            </legend>
            <div className="flex flex-col gap-4">
              <Field label="Benchmark State">
                <select
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  className="border border-gray-400 text-sm px-3 bg-white w-full md:w-56 min-h-[44px]"
                >
                  <option value="California">California</option>
                  <option value="Texas">Texas</option>
                  <option value="Illinois">Illinois</option>
                  <option value="New York">New York</option>
                </select>
              </Field>
              <Field label="AQI prediction date">
                <select
                  value={predictionDay}
                  onChange={(event) => setPredictionDay(event.target.value)}
                  className="min-h-[44px] w-full border border-gray-400 bg-white px-3 text-sm md:w-56"
                >
                  <option value="today">Today ({getLocalDateString()})</option>
                  <option value="tomorrow">Tomorrow ({getLocalDateString(1)})</option>
                </select>
              </Field>
              <div className="border border-gray-300 bg-gray-50 p-3" aria-live="polite">
                <p className="text-xs font-medium text-[#294A70]">
                  Predicted AQI · {state} · {predictionDate}
                </p>
                {predictionLoading ? (
                  <p className="mt-1 text-sm text-gray-600">
                    Calculating AQI with the regression model…
                  </p>
                ) : aqiPrediction ? (
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span className="text-2xl font-bold text-black">
                      {aqiPrediction.estimated_aqi.toFixed(1)}
                    </span>
                    <span
                      className="px-2 py-1 text-xs font-medium"
                      style={{
                        backgroundColor: predictedCategory.color,
                        color: predictedCategory.text,
                      }}
                    >
                      {predictedCategory.label}
                    </span>
                  </div>
                ) : (
                  <p className="mt-1 text-sm text-red-700" role="alert">
                    {predictionError || "AQI prediction is unavailable."}
                  </p>
                )}
                <p className="mt-1 text-xs text-gray-600">
                  This predicted AQI is used automatically by your advisory. The seasonal
                  estimate is not a live reading or validated forecast.
                </p>
              </div>
            </div>
          </fieldset>

          {/* Action CTAs */}
          <div className="border-t border-gray-200 pt-4" data-tour="profile-submit">
            <PrimaryButton
              onClick={handleSave}
              className="w-full md:w-auto"
              disabled={loading || predictionLoading || !aqiPrediction}
            >
              {loading ? "Running all three models..." : "Run Predicted-AQI Advisory"}
            </PrimaryButton>
            {hasFormErrors && (
              <p className="text-xs text-red-600 mt-2 font-medium">
                Complete the required fields with valid values before submitting.
              </p>
            )}

            {/* Nielsen H3: User Control & Freedom - Two-Step Reset */}
            <div className="mt-4 pt-4 border-t border-dashed border-gray-200">
              <button
                onClick={handleResetRequest}
                className="text-xs text-[#294A70] underline hover:opacity-70 min-h-[44px] flex items-center"
              >
                Reset to Default
              </button>
            </div>
          </div>
        </div>
      </Card>

      {resetPending && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-profile-title"
            className="w-full max-w-sm border-2 border-[#294A70] bg-white p-5 shadow-xl"
          >
            <h2 id="reset-profile-title" className="font-heading font-semibold text-[#294A70] mb-2">
              Reset profile selections?
            </h2>
            <p className="text-sm text-black mb-4">
              This will clear the current form selections and restore the defaults. This action cannot be undone.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                onClick={handleResetConfirm}
                className="flex-1 border border-[#294A70] bg-white px-4 min-h-[44px] text-sm font-medium text-[#294A70] hover:bg-[#294A70]/10"
              >
                Confirm Reset
              </button>
              <button
                onClick={handleResetCancel}
                className="flex-1 bg-[#294A70] px-4 min-h-[44px] text-sm font-medium text-white hover:opacity-90"
              >
                Keep Profile
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
