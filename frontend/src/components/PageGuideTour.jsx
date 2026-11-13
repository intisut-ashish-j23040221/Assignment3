import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import useTourKeyboard from "../hooks/useTourKeyboard";

const POPOVER_WIDTH = 340;
const VIEWPORT_PADDING = 16;

function getPopoverPosition(target, popover, preferredPlacement) {
  const gap = 14;
  const placements = preferredPlacement
    ? [preferredPlacement, "bottom", "top", "right", "left"]
    : ["bottom", "top", "right", "left"];
  const width = Math.min(POPOVER_WIDTH, window.innerWidth - VIEWPORT_PADDING * 2);
  const height = popover?.offsetHeight || 220;
  const positions = {
    bottom: {
      left: target.left + target.width / 2 - width / 2,
      top: target.bottom + gap,
      fits: target.bottom + gap + height <= window.innerHeight - VIEWPORT_PADDING,
    },
    top: {
      left: target.left + target.width / 2 - width / 2,
      top: target.top - height - gap,
      fits: target.top - height - gap >= VIEWPORT_PADDING,
    },
    right: {
      left: target.right + gap,
      top: target.top + target.height / 2 - height / 2,
      fits: target.right + gap + width <= window.innerWidth - VIEWPORT_PADDING,
    },
    left: {
      left: target.left - width - gap,
      top: target.top + target.height / 2 - height / 2,
      fits: target.left - width - gap >= VIEWPORT_PADDING,
    },
  };
  const placement = placements.find((name) => positions[name]?.fits) || "bottom";
  const position = positions[placement];

  return {
    placement,
    left: Math.max(VIEWPORT_PADDING, Math.min(position.left, window.innerWidth - width - VIEWPORT_PADDING)),
    top: Math.max(VIEWPORT_PADDING, Math.min(position.top, window.innerHeight - height - VIEWPORT_PADDING)),
    width,
  };
}

function Arrow({ placement }) {
  const classes = {
    bottom: "left-1/2 -top-2 -translate-x-1/2 border-b-8 border-x-8 border-x-transparent border-b-white",
    top: "left-1/2 -bottom-2 -translate-x-1/2 rotate-180 border-b-8 border-x-8 border-x-transparent border-b-white",
    right: "-left-2 top-1/2 -translate-y-1/2 -rotate-90 border-b-8 border-x-8 border-x-transparent border-b-white",
    left: "-right-2 top-1/2 -translate-y-1/2 rotate-90 border-b-8 border-x-8 border-x-transparent border-b-white",
  };

  return <span aria-hidden="true" className={`absolute h-0 w-0 ${classes[placement]}`} />;
}

export default function PageGuideTour({ steps, onClose }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState(null);
  const [popoverPosition, setPopoverPosition] = useState(null);
  const popoverRef = useRef(null);
  const targetRef = useRef(null);
  const step = steps[stepIndex];

  useTourKeyboard({
    active: Boolean(step && popoverPosition),
    dialogRef: popoverRef,
    stepIndex,
    stepCount: steps.length,
    setStepIndex,
    onClose,
  });

  const updatePosition = useCallback(() => {
    const target = document.querySelector(step?.target);
    if (!target) {
      setTargetRect(null);
      setPopoverPosition(null);
      return false;
    }

    targetRef.current = target;
    const rect = target.getBoundingClientRect();
    setTargetRect({
      top: rect.top,
      left: rect.left,
      right: rect.right,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
    });
    setPopoverPosition(getPopoverPosition(rect, popoverRef.current, step.placement));
    return true;
  }, [step]);

  useLayoutEffect(() => {
    if (!step) return undefined;
    let attempts = 0;
    let retryTimer;
    const findAndPosition = () => {
      const target = document.querySelector(step.target);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        updatePosition();
        return;
      }

      attempts += 1;
      if (attempts < 20) {
        retryTimer = window.setTimeout(findAndPosition, 100);
      } else {
        const width = Math.min(POPOVER_WIDTH, window.innerWidth - VIEWPORT_PADDING * 2);
        setPopoverPosition({
          placement: "bottom",
          left: (window.innerWidth - width) / 2,
          top: Math.max(VIEWPORT_PADDING, (window.innerHeight - 220) / 2),
          width,
        });
      }
    };

    findAndPosition();
    return () => window.clearTimeout(retryTimer);
  }, [step, updatePosition]);

  useEffect(() => {
    if (!step) return undefined;
    const handleViewportChange = () => updatePosition();
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    const observer = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(handleViewportChange);
    if (targetRef.current) observer?.observe(targetRef.current);

    return () => {
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
      observer?.disconnect();
    };
  }, [step, updatePosition, targetRect]);

  if (!step) return null;

  const moveToStep = (nextIndex) => {
    setStepIndex(nextIndex);
    setTargetRect(null);
    setPopoverPosition(null);
  };

  return (
    <div className="fixed inset-0 z-[100] pointer-events-none" aria-live="polite">
      {targetRect ? (
        <div
          aria-hidden="true"
          className="fixed rounded border-2 border-brand-cta transition-all duration-200"
          style={{
            top: targetRect.top - 4,
            left: targetRect.left - 4,
            width: targetRect.width + 8,
            height: targetRect.height + 8,
            boxShadow: "0 0 0 9999px rgba(17, 24, 39, 0.62)",
          }}
        />
      ) : (
        <div className="fixed inset-0 bg-gray-900/60" />
      )}
      {popoverPosition && (
        <section
          ref={popoverRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="page-guide-title"
          aria-describedby="page-guide-description page-guide-keyboard-help"
          tabIndex={-1}
          className="pointer-events-auto fixed border-2 border-brand-header bg-white p-4 shadow-xl"
          style={{
            left: popoverPosition.left,
            top: popoverPosition.top,
            width: popoverPosition.width,
          }}
        >
          {targetRect && <Arrow placement={popoverPosition.placement} />}
          <header className="mb-2 flex items-start justify-between gap-3">
            <h2
              id="page-guide-title"
              className="text-sm font-heading font-semibold text-brand-header"
            >
              {step.title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-lg leading-none text-brand-header hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-secondary"
              aria-label="Close page guide"
            >
              ×
            </button>
          </header>
          <p id="page-guide-description" className="text-sm leading-relaxed text-black">
            {step.body}
          </p>
          {!targetRect && (
            <p className="mt-2 text-xs text-gray-600" role="status">
              This section is not currently available in the page view.
            </p>
          )}
          <footer className="mt-4 flex items-center justify-between gap-2 border-t border-gray-200 pt-3">
            <span className="text-xs font-mono text-gray-600">
              {stepIndex + 1} of {steps.length}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => moveToStep(stepIndex - 1)}
                disabled={stepIndex === 0}
                className="min-h-[36px] border border-brand-secondary bg-white px-3 text-xs text-brand-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-secondary disabled:cursor-not-allowed disabled:opacity-40"
              >
                ← Previous
              </button>
              {stepIndex < steps.length - 1 && (
                <button
                  type="button"
                  onClick={() => moveToStep(stepIndex + 1)}
                  className="min-h-[36px] border border-brand-cta bg-brand-cta px-3 text-xs font-semibold text-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-secondary"
                >
                  Next →
                </button>
              )}
            </div>
          </footer>
          <p
            id="page-guide-keyboard-help"
            className="mt-2 text-xs text-gray-600"
          >
            Keyboard: Tab to move between controls, Left/Right Arrow to change steps, Escape to close.
          </p>
        </section>
      )}
    </div>
  );
}
