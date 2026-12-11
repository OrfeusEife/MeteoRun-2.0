import type { SVGProps } from 'react';

export function RunnerIcon({ className = 'h-4 w-4', ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <circle cx="15" cy="4.5" r="2" />
      <path d="M9.5 9.5 13 8l2 3.5 3.5 1" />
      <path d="M13 8l-2.5 5.5 4.5 2.5-1 5" />
      <path d="M10.5 13.5 7 16.5l-3-1" />
      <path d="M9.5 9.5 6.5 11" />
    </svg>
  );
}
