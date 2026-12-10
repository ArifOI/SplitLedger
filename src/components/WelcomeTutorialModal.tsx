import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, X } from 'lucide-react';

interface TourStep {
  target: string;
  title: string;
  phrase: string;
}

interface WelcomeTutorialModalProps {
  open: boolean;
  onFinish: () => Promise<void> | void;
}

const TOUR_STEPS: TourStep[] = [
  {
    target: 'tab-overview',
    title: 'Overview',
    phrase: 'Balances, debts & group currency.',
  },
  {
    target: 'tab-expenses',
    title: 'Expenses',
    phrase: 'Log, search & split every bill.',
  },
  {
    target: 'tab-analytics',
    title: 'Analytics',
    phrase: 'Spending donuts & CSV export.',
  },
  {
    target: 'tab-chat',
    title: 'Chat',
    phrase: 'Permanent group & 1-to-1 chat.',
  },
  {
    target: 'add-expense',
    title: 'Add Expense',
    phrase: 'Tap here to add a new bill.',
  },
  {
    target: 'sidebar-menu',
    title: 'Groups & QR',
    phrase: 'Trips, 1-to-1s, payment QR & Settings.',
  },
];

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
  borderRadius: number;
}

const FLUID_SPRING = {
  type: 'spring' as const,
  stiffness: 290,
  damping: 30,
  mass: 0.85,
};

function findVisibleTargetRect(targetKey: string, viewportW: number, viewportH: number): TargetRect | null {
  const nodes = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${targetKey}"]`));
  for (const el of nodes) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      const style = window.getComputedStyle(el);
      const parsedRadius = parseFloat(style.borderRadius);
      const computedRadius = Number.isFinite(parsedRadius) ? parsedRadius : 0;

      // Match each button's exact size & position; only add minimal breathing room to bare desktop text links
      const isCompactTextLink = r.height < 34 && computedRadius === 0;
      const padX = isCompactTextLink ? 8 : 0;
      const padY = isCompactTextLink ? 4 : 0;

      const left = Math.max(0, r.left - padX);
      const top = Math.max(0, r.top - padY);
      const right = Math.min(viewportW, r.right + padX);
      const bottom = Math.min(viewportH, r.bottom + padY);
      const width = Math.max(16, right - left);
      const height = Math.max(16, bottom - top);

      // Preserve exact corner radius of rounded buttons; keep full-height sidebar flush (0px); soften unrounded tab cells slightly
      const isFullSidebar = height > viewportH * 0.45;
      const borderRadius = isFullSidebar
        ? 0
        : computedRadius > 0
          ? Math.min(computedRadius, Math.min(width, height) / 2)
          : isCompactTextLink
            ? 8
            : 10;

      return { top, left, width, height, borderRadius };
    }
  }
  return null;
}

export const WelcomeTutorialModal: React.FC<WelcomeTutorialModalProps> = ({
  open,
  onFinish,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [activeSteps, setActiveSteps] = useState<TourStep[]>(TOUR_STEPS);
  const [rect, setRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState({
    width: typeof window !== 'undefined' ? window.innerWidth : 1024,
    height: typeof window !== 'undefined' ? window.innerHeight : 768,
  });
  const [tooltipHeight, setTooltipHeight] = useState(118);
  const [closing, setClosing] = useState(false);

  const tooltipRef = useRef<HTMLDivElement>(null);

  const currentStep = activeSteps[Math.min(stepIndex, Math.max(0, activeSteps.length - 1))];

  const measure = useCallback(() => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    setViewport({ width: w, height: h });
    if (!open) {
      setRect(null);
      return;
    }
    const found = TOUR_STEPS.filter((s) => findVisibleTargetRect(s.target, w, h) !== null);
    const nextSteps = found.length > 0 ? found : TOUR_STEPS;
    setActiveSteps((prev) => {
      if (
        prev.length === nextSteps.length &&
        prev.every((step, idx) => step.target === nextSteps[idx].target)
      ) {
        return prev;
      }
      return nextSteps;
    });
    const targetStep = nextSteps[Math.min(stepIndex, Math.max(0, nextSteps.length - 1))];
    setRect(targetStep ? findVisibleTargetRect(targetStep.target, w, h) : null);
  }, [open, stepIndex]);

  useEffect(() => {
    if (!open) {
      setStepIndex(0);
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    measure();
    const raf = window.requestAnimationFrame(measure);
    const timer = window.setTimeout(measure, 160);
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
    };
  }, [open, measure]);

  useEffect(() => {
    if (open) {
      measure();
    }
  }, [open, stepIndex, measure]);

  useLayoutEffect(() => {
    if (open && tooltipRef.current) {
      const h = tooltipRef.current.getBoundingClientRect().height;
      if (h > 0) setTooltipHeight(h);
    }
  }, [open, stepIndex, currentStep?.title, currentStep?.phrase]);

  if (!open || !currentStep) return null;

  const isLast = stepIndex >= activeSteps.length - 1;

  const handleDone = async () => {
    setClosing(true);
    try {
      await onFinish();
      setStepIndex(0);
    } finally {
      setClosing(false);
    }
  };

  const handleNext = () => {
    if (isLast) {
      handleDone();
    } else {
      setStepIndex((i) => Math.min(activeSteps.length - 1, i + 1));
    }
  };

  const spotX = rect ? rect.left : viewport.width / 2 - 44;
  const spotY = rect ? rect.top : viewport.height / 2 - 22;
  const spotW = rect ? rect.width : 88;
  const spotH = rect ? rect.height : 44;
  const spotRadius = rect ? rect.borderRadius : 12;

  // Compute floating tooltip position & pointer direction from exact spotlight geometry
  const tooltipW = Math.min(276, viewport.width - 24);
  const centerX = spotX + spotW / 2;
  const centerY = spotY + spotH / 2;
  const gap = 14;

  let placement: 'above' | 'below' | 'right' = 'below';
  if (rect && rect.height > viewport.height * 0.45 && rect.left < viewport.width * 0.35) {
    placement = 'right';
  } else if (centerY > viewport.height * 0.62) {
    placement = 'above';
  } else {
    placement = 'below';
  }

  let tooltipLeft = Math.max(12, Math.min(viewport.width - tooltipW - 12, centerX - tooltipW / 2));
  let tooltipTop = Math.min(viewport.height - tooltipHeight - 12, spotY + spotH + gap);

  if (placement === 'above') {
    tooltipTop = Math.max(12, spotY - tooltipHeight - gap);
  } else if (placement === 'right') {
    tooltipLeft = Math.min(viewport.width - tooltipW - 12, spotX + spotW + gap);
    tooltipTop = Math.max(84, Math.min(viewport.height - tooltipHeight - 24, spotY + 72));
  }

  // Exact horizontal pointer offset aimed right at the highlighted button center
  const arrowLeft = Math.max(20, Math.min(tooltipW - 20, centerX - tooltipLeft));

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-50 overflow-hidden no-print select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Quick app tour"
    >
      {/* Clickable transparent layer to advance on backdrop tap */}
      <button
        type="button"
        aria-label="Next tip"
        onClick={handleNext}
        className="fixed inset-0 w-full h-full bg-transparent cursor-pointer"
      />

      {/* Unified Spotlight Mask + Emerald Pointer Box: single motion.div guarantees 100% locked-step motion */}
      <motion.div
        aria-hidden="true"
        initial={false}
        animate={{
          left: spotX,
          top: spotY,
          width: spotW,
          height: spotH,
          borderRadius: spotRadius,
        }}
        transition={FLUID_SPRING}
        className="fixed pointer-events-none"
        style={{
          boxShadow:
            '0 0 0 9999px rgba(2, 6, 23, 0.72), 0 0 0 2px #34d399, 0 0 0 6px rgba(16, 185, 129, 0.24)',
        }}
      />

      {/* Fluidic Floating Callout + Synchronized Pointer Arrow */}
      <motion.div
        ref={tooltipRef}
        initial={false}
        animate={{
          left: tooltipLeft,
          top: tooltipTop,
        }}
        transition={FLUID_SPRING}
        className="fixed z-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-4 text-slate-900 dark:text-slate-100"
        style={{ width: tooltipW }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Synchronized pointer triangle */}
        {placement === 'below' && (
          <motion.div
            initial={false}
            animate={{ left: arrowLeft - 7 }}
            transition={FLUID_SPRING}
            className="absolute -top-2 w-3.5 h-3.5 rotate-45 bg-white dark:bg-slate-900 border-l border-t border-slate-200 dark:border-slate-700"
          />
        )}
        {placement === 'above' && (
          <motion.div
            initial={false}
            animate={{ left: arrowLeft - 7 }}
            transition={FLUID_SPRING}
            className="absolute -bottom-2 w-3.5 h-3.5 rotate-45 bg-white dark:bg-slate-900 border-r border-b border-slate-200 dark:border-slate-700"
          />
        )}
        {placement === 'right' && (
          <div className="absolute -left-2 top-6 w-3.5 h-3.5 rotate-45 bg-white dark:bg-slate-900 border-l border-b border-slate-200 dark:border-slate-700" />
        )}

        <div className="flex items-start justify-between gap-2">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={currentStep.target}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-0.5 min-w-0"
            >
              <p className="font-display text-sm font-bold text-emerald-700 dark:text-emerald-400">
                {currentStep.title}
              </p>
              <p className="text-xs text-slate-700 dark:text-slate-200 leading-snug">
                {currentStep.phrase}
              </p>
            </motion.div>
          </AnimatePresence>
          <button
            type="button"
            disabled={closing}
            onClick={handleDone}
            className="min-h-[32px] min-w-[32px] -mr-1 -mt-1 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors cursor-pointer shrink-0"
            aria-label="Close tour"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-slate-400">
            {stepIndex + 1} / {activeSteps.length}
          </span>
          <div className="flex items-center gap-3">
            {!isLast && (
              <button
                type="button"
                disabled={closing}
                onClick={handleDone}
                className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white px-1 py-1 transition-colors cursor-pointer"
              >
                Skip
              </button>
            )}
            <button
              type="button"
              disabled={closing}
              onClick={handleNext}
              className="min-h-[32px] px-1.5 bg-transparent border-0 text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer group"
            >
              <span>{isLast ? 'Done' : 'Next'}</span>
              {!isLast && (
                <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              )}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
