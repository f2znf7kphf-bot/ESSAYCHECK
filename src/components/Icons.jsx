export function LogoMark({ size = 34 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect width="64" height="64" rx="16" fill="var(--navy-800)" />
      <path d="M17 21h30v5H17zm0 11h22v5H17zm0 11h13v5H17z" fill="var(--blue-300)" />
      <path d="M37 39l5 5 10-12" stroke="#ffffff" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const base = {
  width: 26,
  height: 26,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': 'true',
  focusable: 'false',
};

export function GrammarIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M4 6.5h10M4 12h7M4 17.5h5" />
      <path d="M15.5 15.5l2.4 2.4 4-4.6" />
    </svg>
  );
}

export function VocabularyIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M5 4.5h6.5a3.5 3.5 0 0 1 0 7H5z" />
      <path d="M5 4.5v15" />
      <path d="M14.5 13.5l2 2 3.5-4" />
    </svg>
  );
}

export function RubricIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M12 3l8 3.2v5.6c0 4.4-3.2 8.1-8 9.3-4.8-1.2-8-4.9-8-9.3V6.2z" />
      <path d="M8.8 11.8l2.4 2.4 4.2-4.8" />
    </svg>
  );
}

export function SparkIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
      <path d="M18.5 16.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />
    </svg>
  );
}

export function PrintIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M7 9V4h10v5" />
      <rect x="4" y="9" width="16" height="7" rx="2" />
      <path d="M7 14h10v6H7z" />
    </svg>
  );
}

export function RefreshIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M20 12a8 8 0 1 1-2.6-5.9" />
      <path d="M20 4.5V10h-5.4" />
    </svg>
  );
}

export function ArrowIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M5 12h13" />
      <path d="M13 6.5l5.5 5.5-5.5 5.5" />
    </svg>
  );
}

export function CheckIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M5 12.5l4.5 4.5L19 7" />
    </svg>
  );
}

export function AlertIcon(props) {
  return (
    <svg {...base} {...props}>
      <path d="M12 4.5l8.5 15h-17z" />
      <path d="M12 10v4.2" />
      <path d="M12 17.2h.01" />
    </svg>
  );
}
