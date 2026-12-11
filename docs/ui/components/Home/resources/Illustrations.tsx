import { type SVGProps } from 'react';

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

const MOBILE_GRID_STEP_MS = 250;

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

export function MobileDevIllustration(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 199.2 200.12" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <g clipPath="url(#mobile-dev-clip0_0_31)" stroke="currentColor">
        {/* A faint copy of the grid stays visible while the drawn grid fades out. */}
        <g className="home-anim-grid-base">
          {MOBILE_GRID_PATHS.map(({ d }) => (
            <path key={d} d={d} />
          ))}
        </g>
        <g className="home-anim-live">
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
