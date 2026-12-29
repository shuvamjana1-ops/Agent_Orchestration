export function BrandLogo({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className="shrink-0"
      aria-hidden="true"
    >
      <rect
        width="64"
        height="64"
        rx="14"
        fill="var(--cc-logo-bg)"
        stroke="var(--cc-logo-ring)"
        strokeWidth="3.5"
      />
      <path
        d="M32 20 L19 42 M32 20 L45 42 M23 42 H41"
        stroke="var(--cc-logo-line)"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="19" r="7.5" fill="var(--cc-logo-node)" />
      <circle cx="32" cy="19" r="3" fill="var(--cc-logo-bg)" />
      <circle
        cx="19"
        cy="43"
        r="6"
        fill="var(--cc-logo-accent)"
        stroke="var(--cc-logo-node)"
        strokeWidth="2.5"
      />
      <circle
        cx="45"
        cy="43"
        r="6"
        fill="var(--cc-logo-accent)"
        stroke="var(--cc-logo-node)"
        strokeWidth="2.5"
      />
    </svg>
  );
}
