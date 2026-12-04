import { type RefObject, type SVGProps, useEffect, useRef, useState } from 'react';

// Strokes use currentColor, so the illustrations follow the theme and keep a transparent background.

// The keyline grid of the app icon. Each line draws from the center to both ends, and the
// circles draw from the top to the bottom on both sides.
const MOBILE_GRID_LINES = [
  { line: [99.8104, -3.68047, 99.8104, 204.223], step: 0 },
  { line: [-4.14141, 100.271, 203.762, 100.271], step: 0 },
  { line: [8.76912, 9.23005, 190.642, 191.103], step: 1 },
  { line: [190.642, 9.43966, 8.97872, 191.103], step: 1 },
  { line: [62.4685, -3.68047, 62.4685, 204.223], step: 2 },
  { line: [137.152, -3.68047, 137.152, 204.223], step: 2 },
  { line: [-4.14141, 62.9294, 203.762, 62.9294], step: 2 },
  { line: [-4.14141, 137.613, 203.762, 137.613], step: 2 },
];

const MOBILE_GRID_CIRCLES = [
  { cx: 99.8276, cy: 100.2887, r: 51.9439, step: 3 },
  { cx: 99.5715, cy: 100.0325, r: 90.3316, step: 4 },
];

const MOBILE_GRID_STEP_MS = 140;

function getMobileGridPaths() {
  const paths: { d: string; step: number }[] = [];
  for (const { line, step } of MOBILE_GRID_LINES) {
    const [x1, y1, x2, y2] = line;
    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;
    paths.push(
      { d: `M${midX} ${midY}L${x1} ${y1}`, step },
      { d: `M${midX} ${midY}L${x2} ${y2}`, step }
    );
  }
  for (const { cx, cy, r, step } of MOBILE_GRID_CIRCLES) {
    paths.push(
      { d: `M${cx} ${cy - r}A${r} ${r} 0 0 1 ${cx} ${cy + r}`, step },
      { d: `M${cx} ${cy - r}A${r} ${r} 0 0 0 ${cx} ${cy + r}`, step }
    );
  }
  return paths;
}

const MOBILE_GRID_PATHS = getMobileGridPaths();

// Becomes true the first time the element is mostly in view, and stays true.
function useHasBeenInView(ref: RefObject<Element | null>) {
  const [hasBeenInView, setHasBeenInView] = useState(false);

  useEffect(
    function observeVisibility() {
      const element = ref.current;
      if (!element || typeof IntersectionObserver === 'undefined') {
        return;
      }
      const observer = new IntersectionObserver(
        entries => {
          if (entries.some(entry => entry.isIntersecting)) {
            setHasBeenInView(true);
            observer.disconnect();
          }
        },
        { threshold: 0.5 }
      );
      observer.observe(element);
      return function didUnmount() {
        observer.disconnect();
      };
    },
    [ref]
  );

  return hasBeenInView;
}

export function MobileDevIllustration(props: SVGProps<SVGSVGElement>) {
  const ref = useRef<SVGSVGElement>(null);
  const hasBeenInView = useHasBeenInView(ref);

  return (
    <svg
      ref={ref}
      viewBox="0 0 199.2 200.12"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      data-revealed={hasBeenInView || undefined}
      {...props}>
      <g clipPath="url(#mobile-dev-clip0_0_31)" stroke="currentColor">
        {MOBILE_GRID_PATHS.map(({ d, step }) => (
          <path
            key={d}
            d={d}
            pathLength={1}
            className="home-anim-draw"
            style={{ animationDelay: `${step * MOBILE_GRID_STEP_MS}ms` }}
          />
        ))}
      </g>
      <rect x="0.5" y="0.5" width="198.2" height="199.12" rx="57.7711" stroke="currentColor" />
      <defs>
        <clipPath id="mobile-dev-clip0_0_31">
          <rect width="199.2" height="200.12" rx="58.2711" fill="white" />
        </clipPath>
      </defs>
    </svg>
  );
}

export function EnterpriseIllustration(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 260 200" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <g clipPath="url(#enterprise-clip0_0_17)">
        <circle cx="130" cy="100" r="99.5" stroke="currentColor" />
        <g className="home-anim-globe">
          <mask id="enterprise-stroke0_0_17" fill="white">
            <path d="M130 185C74.7716 185 30.0001 146.72 30.0001 99.5C30.0001 52.2796 74.7716 14 130 14C185.229 14 230 52.2797 230 99.5C230 146.72 185.229 185 130 185Z" />
          </mask>
          <ellipse
            cx="130"
            cy="99.5"
            rx="100"
            ry="85.5"
            strokeWidth="2"
            stroke="currentColor"
            mask="url(#enterprise-stroke0_0_17)"
          />
          <mask id="enterprise-stroke1_0_17" fill="white">
            <path d="M130 145C74.7716 145 30.0001 124.629 30.0001 99.5C30.0001 74.371 74.7716 54 130 54C185.229 54 230 74.371 230 99.5C230 124.629 185.229 145 130 145Z" />
          </mask>
          <ellipse
            cx="130"
            cy="99.5"
            rx="100"
            ry="45.5"
            strokeWidth="2"
            stroke="currentColor"
            mask="url(#enterprise-stroke1_0_17)"
          />
          <mask id="enterprise-stroke2_0_17" fill="white">
            <path d="M215.499 99.5C215.499 154.728 177.22 199.5 129.999 199.5C82.7791 199.5 44.4995 154.728 44.4995 99.5C44.4995 44.2715 82.7791 -0.499996 129.999 -0.499996C177.22 -0.499996 215.499 44.2715 215.499 99.5Z" />
          </mask>
          <ellipse
            className="home-anim-meridian"
            style={{ animationDelay: '0s' }}
            cx="129.999"
            cy="99.5"
            rx="85.5"
            ry="100"
            strokeWidth="2"
            stroke="currentColor"
            mask="url(#enterprise-stroke2_0_17)"
          />
          <mask id="enterprise-stroke3_0_17" fill="white">
            <path d="M175.499 99.5C175.499 154.728 155.128 199.5 129.999 199.5C104.87 199.5 84.4995 154.728 84.4995 99.5C84.4995 44.2715 104.87 -0.499998 129.999 -0.499998C155.128 -0.499998 175.499 44.2715 175.499 99.5Z" />
          </mask>
          <ellipse
            className="home-anim-meridian"
            style={{ animationDelay: '-3s' }}
            cx="129.999"
            cy="99.5"
            rx="45.5"
            ry="100"
            strokeWidth="2"
            stroke="currentColor"
            mask="url(#enterprise-stroke3_0_17)"
          />
          <line x1="130.5" y1="2.18557e-08" x2="130.5" y2="200" stroke="currentColor" />
          <line x1="229.995" y1="100.505" x2="29.995" y2="100.505" stroke="currentColor" />
        </g>
      </g>
      <defs>
        <clipPath id="enterprise-clip0_0_17">
          <rect width="260" height="200" fill="white" />
        </clipPath>
      </defs>
    </svg>
  );
}

export function StudentsIllustration(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 260 200" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <g clipPath="url(#students-clip0_0_9)">
        <mask id="students-stroke0_0_9" fill="white">
          <path d="M130.666 100C130.666 155.228 111.19 200 87.166 200C63.1416 200 43.666 155.228 43.666 100C43.666 44.7715 63.1416 0 87.166 0C111.19 0 130.666 44.7715 130.666 100Z" />
        </mask>
        <ellipse
          className="home-anim-breathe"
          style={{ animationDelay: '0s' }}
          cx="87.166"
          cy="100"
          rx="43.5"
          ry="100"
          strokeWidth="2"
          stroke="currentColor"
          mask="url(#students-stroke0_0_9)"
        />
        <mask id="students-stroke1_0_9" fill="white">
          <path d="M130.666 100C130.666 155.228 101.341 200 65.166 200C28.9914 200 -0.333984 155.228 -0.333984 100C-0.333984 44.7715 28.9914 0 65.166 0C101.341 0 130.666 44.7715 130.666 100Z" />
        </mask>
        <ellipse
          className="home-anim-breathe"
          style={{ animationDelay: '-1.2s' }}
          cx="65.166"
          cy="100"
          rx="65.5"
          ry="100"
          strokeWidth="2"
          stroke="currentColor"
          mask="url(#students-stroke1_0_9)"
        />
        <mask id="students-stroke2_0_9" fill="white">
          <path d="M130.666 100C130.666 155.228 120.369 200 107.666 200C94.9635 200 84.666 155.228 84.666 100C84.666 44.7715 94.9635 0 107.666 0C120.369 0 130.666 44.7715 130.666 100Z" />
        </mask>
        <ellipse
          className="home-anim-breathe"
          style={{ animationDelay: '-2.4s' }}
          cx="107.666"
          cy="100"
          rx="23"
          ry="100"
          strokeWidth="2"
          stroke="currentColor"
          mask="url(#students-stroke2_0_9)"
        />
        <mask id="students-stroke3_0_9" fill="white">
          <path d="M129.666 100C129.666 155.228 139.963 200 152.666 200C165.369 200 175.666 155.228 175.666 100C175.666 44.7715 165.369 0 152.666 0C139.963 0 129.666 44.7715 129.666 100Z" />
        </mask>
        <ellipse
          className="home-anim-breathe"
          style={{ animationDelay: '-0.6s' }}
          cx="152.666"
          cy="100"
          rx="23"
          ry="100"
          strokeWidth="2"
          stroke="currentColor"
          mask="url(#students-stroke3_0_9)"
        />
        <mask id="students-stroke4_0_9" fill="white">
          <path d="M215.666 100C215.666 155.228 196.19 200 172.166 200C148.142 200 128.666 155.228 128.666 100C128.666 44.7715 148.142 0 172.166 0C196.19 0 215.666 44.7715 215.666 100Z" />
        </mask>
        <ellipse
          className="home-anim-breathe"
          style={{ animationDelay: '-1.8s' }}
          cx="172.166"
          cy="100"
          rx="43.5"
          ry="100"
          strokeWidth="2"
          stroke="currentColor"
          mask="url(#students-stroke4_0_9)"
        />
        <mask id="students-stroke5_0_9" fill="white">
          <path d="M259.666 100C259.666 155.228 230.341 200 194.166 200C157.991 200 128.666 155.228 128.666 100C128.666 44.7715 157.991 0 194.166 0C230.341 0 259.666 44.7715 259.666 100Z" />
        </mask>
        <ellipse
          className="home-anim-breathe"
          style={{ animationDelay: '-3s' }}
          cx="194.166"
          cy="100"
          rx="65.5"
          ry="100"
          strokeWidth="2"
          stroke="currentColor"
          mask="url(#students-stroke5_0_9)"
        />
        <line x1="130.166" y1="2.18557e-08" x2="130.166" y2="200" stroke="currentColor" />
      </g>
      <defs>
        <clipPath id="students-clip0_0_9">
          <rect width="260" height="200" fill="white" />
        </clipPath>
      </defs>
    </svg>
  );
}

export function AgenticWorkflowsIllustration(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 260 200" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <g clipPath="url(#agentic-workflows-clip0_0_49)">
        <rect
          x="30.5501"
          y="0.550576"
          width="198.899"
          height="198.899"
          rx="99.4495"
          strokeWidth="1.10094"
          stroke="currentColor"
        />
        <mask id="agentic-workflows-stroke0_0_49" fill="white">
          <path d="M130 155C74.7715 155 30 130.376 30 100C30 69.6243 74.7715 45 130 45C185.228 45 230 69.6243 230 100C230 130.376 185.228 155 130 155Z" />
        </mask>
        <ellipse
          className="home-anim-orbit"
          cx="130"
          cy="100"
          rx="100"
          ry="55"
          strokeWidth="2"
          stroke="currentColor"
          mask="url(#agentic-workflows-stroke0_0_49)"
        />
        <mask id="agentic-workflows-stroke1_0_49" fill="white">
          <path d="M75 100C75 44.7715 99.6243 -7.46378e-06 130 -4.80825e-06C160.376 -2.15273e-06 185 44.7715 185 100C185 155.228 160.376 200 130 200C99.6243 200 75 155.228 75 100Z" />
        </mask>
        <ellipse
          className="home-anim-orbit"
          cx="130"
          cy="100"
          rx="55"
          ry="100"
          strokeWidth="2"
          stroke="currentColor"
          mask="url(#agentic-workflows-stroke1_0_49)"
        />
        <mask id="agentic-workflows-stroke2_0_49" fill="white">
          <path d="M168.891 138.891C129.838 177.943 80.7682 192.19 59.2893 170.711C37.8105 149.232 52.0567 100.162 91.1091 61.1091C130.162 22.0567 179.232 7.81048 200.711 29.2893C222.19 50.7682 207.943 99.8384 168.891 138.891Z" />
        </mask>
        <path
          className="home-anim-orbit"
          d="M168.891 138.891C129.838 177.943 80.7682 192.19 59.2893 170.711C37.8105 149.232 52.0567 100.162 91.1091 61.1091C130.162 22.0567 179.232 7.81048 200.711 29.2893C222.19 50.7682 207.943 99.8384 168.891 138.891Z"
          strokeWidth="2"
          stroke="currentColor"
          mask="url(#agentic-workflows-stroke2_0_49)"
        />
        <mask id="agentic-workflows-stroke3_0_49" fill="white">
          <path d="M91.1091 138.891C52.0567 99.8384 37.8105 50.7681 59.2893 29.2893C80.7682 7.81046 129.838 22.0567 168.891 61.1091C207.943 100.162 222.19 149.232 200.711 170.711C179.232 192.189 130.162 177.943 91.1091 138.891Z" />
        </mask>
        <path
          className="home-anim-orbit"
          d="M91.1091 138.891C52.0567 99.8384 37.8105 50.7681 59.2893 29.2893C80.7682 7.81046 129.838 22.0567 168.891 61.1091C207.943 100.162 222.19 149.232 200.711 170.711C179.232 192.189 130.162 177.943 91.1091 138.891Z"
          strokeWidth="2"
          stroke="currentColor"
          mask="url(#agentic-workflows-stroke3_0_49)"
        />
        <circle cx="130.334" cy="100" r="29.5" stroke="currentColor" />
      </g>
      <defs>
        <clipPath id="agentic-workflows-clip0_0_49">
          <rect width="260" height="200" fill="white" />
        </clipPath>
      </defs>
    </svg>
  );
}

// The ticks of the gauge, from left to right. The middle tick is the active tick of the static design.
const GAUGE_MIDDLE_TICK = [293, 16, 293, 49];
const GAUGE_TICKS = [
  [53.1, 154.5, 81.7, 171],
  [154.5, 53.1, 171, 81.7],
  GAUGE_MIDDLE_TICK,
  [431.5, 53.1, 415, 81.7],
  [532.9, 154.5, 504.3, 171],
];

// The value arc of the static design, from its faded end to the middle tick.
const GAUGE_VALUE_ARC = 'M68.9 104.9A292.5 292.5 0 0 1 293 0.5';

// The visible part of the ring, from 70 degrees left of the top to 70 degrees right of it.
// Both ends are just below the bottom edge of the illustration.
const GAUGE_RING_ARC = 'M18.14 192.96A292.5 292.5 0 0 1 567.86 192.96';

// The same angles at the radius of the ticks. A wide stroke on this arc covers each tick
// at the moment the filled ring passes it.
const GAUGE_TICK_ARC = 'M48.21 203.9A260.5 260.5 0 0 1 537.79 203.9';

function GaugeTicks() {
  return GAUGE_TICKS.map(([x1, y1, x2, y2]) => (
    <line key={`${x1}-${y1}`} x1={x1} y1={y1} x2={x2} y2={y2} />
  ));
}

export function GetStartedIllustration(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 586 186" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <defs>
        <linearGradient
          id="get-started-gauge"
          className="text-palette-gray12"
          x1="68.9"
          y1="0"
          x2="293"
          y2="0"
          gradientUnits="userSpaceOnUse">
          <stop stopColor="currentColor" stopOpacity="0.15" />
          <stop offset="1" stopColor="currentColor" />
        </linearGradient>
        <mask
          id="get-started-tick-mask"
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="586"
          height="293">
          <path
            d={GAUGE_TICK_ARC}
            stroke="white"
            strokeWidth="40"
            pathLength={100}
            strokeDasharray="100 100"
            className="home-anim-gauge-fill"
          />
        </mask>
      </defs>
      <g className="stroke-palette-gray6">
        <path
          d="M0.5 293A292.5 292.5 0 0 1 68.9 104.9M293 0.5A292.5 292.5 0 0 1 585.5 293"
          strokeDasharray="6 6"
          className="home-anim-static"
        />
        <path
          d="M0.5 293A292.5 292.5 0 0 1 585.5 293"
          strokeDasharray="6 6"
          className="home-anim-live"
        />
        <GaugeTicks />
      </g>
      {/* The static design, for users who turn off motion. */}
      <g className="home-anim-static">
        <path d={GAUGE_VALUE_ARC} stroke="url(#get-started-gauge)" />
        <line
          x1={GAUGE_MIDDLE_TICK[0]}
          y1={GAUGE_MIDDLE_TICK[1]}
          x2={GAUGE_MIDDLE_TICK[2]}
          y2={GAUGE_MIDDLE_TICK[3]}
          className="stroke-palette-gray12"
        />
      </g>
      {/* The ring fills from left to right, and each tick turns solid when the fill passes it. */}
      <g className="home-anim-live home-anim-gauge-complete stroke-palette-gray12">
        <path
          d={GAUGE_RING_ARC}
          pathLength={100}
          strokeDasharray="100 100"
          className="home-anim-gauge-fill"
        />
        <g mask="url(#get-started-tick-mask)">
          <GaugeTicks />
        </g>
      </g>
    </svg>
  );
}
