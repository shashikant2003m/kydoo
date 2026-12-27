export default function Logo() {
  return (
    <svg className="logo" viewBox="0 0 100 100" aria-hidden="true">
      <defs><linearGradient id="kydoo-logo" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7c5ce0" /><stop offset="1" stopColor="#a855f7" /></linearGradient></defs>
      <rect width="100" height="100" rx="24" fill="url(#kydoo-logo)" />
      <rect className="stem" x="24" y="22" width="14" height="56" rx="7" />
      <path d="M48 51L70 29M55 46L71 71" />
    </svg>
  );
}
