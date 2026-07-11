import { useId } from 'react';

interface FruitstormLogoProps {
  size?: number;
  className?: string;
  title?: string;
}

/** Crisp inline brand mark — fruit + branching idea sparks. */
export function FruitstormLogo({
  size = 72,
  className = '',
  title = 'Fruitstorm',
}: FruitstormLogoProps) {
  const uid = useId().replace(/:/g, '');
  const tile = `fs-tile-${uid}`;
  const fruit = `fs-fruit-${uid}`;
  const spark = `fs-spark-${uid}`;
  const soft = `fs-soft-${uid}`;
  const titleId = `fs-title-${uid}`;

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-labelledby={titleId}
    >
      <title id={titleId}>{title}</title>
      <defs>
        <linearGradient id={tile} x1="12" y1="6" x2="52" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2a3548" />
          <stop offset="100%" stopColor="#1a2230" />
        </linearGradient>
        <linearGradient id={fruit} x1="22" y1="24" x2="40" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9dca86" />
          <stop offset="100%" stopColor="#6f9f58" />
        </linearGradient>
        <linearGradient id={spark} x1="32" y1="14" x2="48" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f4f7fb" />
          <stop offset="100%" stopColor="#a8b4c6" />
        </linearGradient>
        <filter id={soft} x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="1.2" stdDeviation="1.2" floodColor="#000" floodOpacity="0.28" />
        </filter>
      </defs>

      <rect width="64" height="64" rx="16" fill={`url(#${tile})`} />
      <rect
        x="0.75"
        y="0.75"
        width="62.5"
        height="62.5"
        rx="15.25"
        fill="none"
        stroke="rgba(255,255,255,0.08)"
        strokeWidth="1.5"
      />

      <g
        fill="none"
        stroke={`url(#${spark})`}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.95"
      >
        <path d="M33.5 28.5 C36 24.5 39.5 21.5 44 19.5" />
        <path d="M44 19.5 L41.2 18.2" />
        <path d="M44 19.5 L43.2 22.4" />
        <path d="M34.2 30.2 C38.2 28.8 42.2 29.4 46.2 32" />
        <path d="M46.2 32 L44.1 33.8" />
        <path d="M46.2 32 L47.4 29.6" />
        <path d="M33.8 32.5 C37.6 34.8 40.4 38.2 41.8 42.5" />
        <path d="M41.8 42.5 L39.4 42.1" />
        <path d="M41.8 42.5 L42.9 40.2" />
      </g>

      <path
        d="M27.2 22.8 C24.6 18.4 21.2 16.2 17.4 15.6 C17.8 19.6 19.8 23.2 24 25.8 C25.2 26.5 26.5 25.2 27.2 22.8Z"
        fill="#8fbe76"
        opacity="0.95"
      />
      <path
        d="M18.6 16.8 C20.8 18.2 23.2 20.4 25.1 23.4"
        fill="none"
        stroke="#5f8a4a"
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.55"
      />

      <path
        d="M30.4 27.2 C29.6 24.8 28.8 22.6 29.6 20.4"
        fill="none"
        stroke="#6b7c5a"
        strokeWidth="1.6"
        strokeLinecap="round"
      />

      <g filter={`url(#${soft})`}>
        <ellipse cx="29.2" cy="38.4" rx="10.4" ry="11.2" fill={`url(#${fruit})`} />
        <ellipse cx="25.8" cy="34.2" rx="3.6" ry="4.4" fill="#d7efc4" opacity="0.35" />
        <path
          d="M22.4 39.2 C24.6 43.6 28.4 45.8 33.2 45.2"
          fill="none"
          stroke="#4f7a3f"
          strokeWidth="1.1"
          strokeLinecap="round"
          opacity="0.28"
        />
      </g>

      <circle cx="32.6" cy="31.2" r="1.6" fill="#f4f7fb" opacity="0.9" />
    </svg>
  );
}
