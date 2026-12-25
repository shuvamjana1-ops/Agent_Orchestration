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
      <rect width="64" height="64" rx="14" fill="#2B1D00" stroke="#B78400" strokeWidth="3.5" />
      <path
        d="M32 20 L19 42 M32 20 L45 42 M23 42 H41"
        stroke="#F5D76A"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="19" r="7.5" fill="#F5D76A" />
      <circle cx="32" cy="19" r="3" fill="#2B1D00" />
      <circle cx="19" cy="43" r="6" fill="#B78400" stroke="#FFF3C2" strokeWidth="2.5" />
      <circle cx="45" cy="43" r="6" fill="#B78400" stroke="#FFF3C2" strokeWidth="2.5" />
    </svg>
  );
}
