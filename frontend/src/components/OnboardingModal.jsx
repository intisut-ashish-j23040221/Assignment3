import React, { useRef, useState } from "react";
import useTourKeyboard from "../hooks/useTourKeyboard";

export default function OnboardingModal({ mode = "global", steps, onClose }) {
  const [step, setStep] = useState(0);
  const tourSteps = Array.isArray(steps) ? steps : [];
  const current = tourSteps[step];
  const dialogRef = useRef(null);

  useTourKeyboard({
    active: Boolean(current),
    dialogRef,
    stepIndex: step,
    stepCount: tourSteps.length,
    setStepIndex: setStep,
    onClose,
  });

  if (!current) return null;

  const isFirst = step === 0;
  const isLast = step === tourSteps.length - 1;
  const tourLabel = mode === "global" ? "Introduction" : "Page Guide";

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4" role="presentation">
      <div className="absolute inset-0 bg-gray-800 opacity-50" onClick={onClose} />
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
        aria-describedby="onboarding-description onboarding-keyboard-help"
        tabIndex={-1}
        className="relative z-10 w-full max-w-lg border-2 border-brand-header bg-white"
      >
        <div className="flex items-center justify-between bg-brand-header px-4 py-3">
          <span className="text-xs font-mono uppercase tracking-widest text-white/80">
            {tourLabel} — Step {current.step ?? step + 1} of {tourSteps.length}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center border border-white/40 px-3 text-xs text-white hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            aria-label={`Close ${tourLabel.toLowerCase()}`}
          >
            ✕ Close
          </button>
        </div>
        <div className="flex gap-1 px-4 pt-4" aria-hidden="true">
          {tourSteps.map((tourStep, index) => (
            <div
              key={`${tourStep.title}-${index}`}
              className={`h-1.5 flex-1 ${index === step ? "bg-brand-cta" : "bg-gray-200"}`}
            />
          ))}
        </div>
        <div className="px-4 py-5">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center border-2 border-brand-header bg-brand-header/10 font-heading text-base font-bold text-brand-header">
              {current.step ?? step + 1}
            </div>
            <div>
              <h2
                id="onboarding-title"
                className="mb-2 text-sm font-heading font-semibold text-brand-header"
              >
                {current.title}
              </h2>
              <p id="onboarding-description" className="text-sm leading-relaxed text-black">
                {current.body}
              </p>
              {current.page && (
                <p className="mt-3 text-xs font-mono text-black">
                  Page: <span className="font-medium text-brand-secondary">{current.page}</span>
                </p>
              )}
            </div>
          </div>
        </div>
        <p
          id="onboarding-keyboard-help"
          className="px-4 pb-3 text-xs text-gray-600"
        >
          Keyboard: Tab to move between controls, Left/Right Arrow to change steps, Escape to close.
        </p>
        <div className="flex items-center justify-between gap-2 border-t border-gray-200 bg-gray-50 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-2 text-xs text-black underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-secondary"
          >
            Skip Introduction
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep((currentStep) => currentStep - 1)}
              disabled={isFirst}
              className="min-h-[44px] border border-brand-secondary bg-white px-4 text-xs text-brand-secondary hover:bg-brand-secondary/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-secondary disabled:cursor-not-allowed disabled:opacity-30"
            >
              ← Back
            </button>
            {isLast ? (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] border border-brand-cta bg-brand-cta px-4 text-xs font-semibold text-black hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-secondary"
              >
                Finish
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStep((currentStep) => currentStep + 1)}
                className="min-h-[44px] border border-brand-cta bg-brand-cta px-4 text-xs font-semibold text-black hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-secondary"
              >
                Next →
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
