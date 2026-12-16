import { type SVGProps } from 'react';

// The Exact mark from the Exact repo (assets/brand/exact-mark.svg), centered in a square box.
// The stroke is thicker than the original, to match the 2px line of the other home icons.
export function ExactIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 -30.9015 161.803 161.803"
      fill="none"
      stroke="currentColor"
      strokeWidth="13.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}>
      <rect x="6.75" y="6.75" width="148.303" height="86.5" rx="8" />
      <path d="M100 6.75v86.5" />
    </svg>
  );
}
