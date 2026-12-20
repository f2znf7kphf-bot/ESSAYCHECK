import { useEffect, useState } from 'react';

export default function ScoreRing({ score = 0, max = 100, level = '' }) {
  const [progress, setProgress] = useState(0);
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  const pct = Math.max(0, Math.min(100, (Number(score) / Number(max || 100)) * 100 || 0));

  useEffect(() => {
    const id = requestAnimationFrame(() => setProgress(pct));
    return () => cancelAnimationFrame(id);
  }, [pct]);

  const offset = circumference - (progress / 100) * circumference;

  return (
    <div className="score-ring" role="img" aria-label={`Overall score ${score} out of ${max}. ${level}`}>
      <svg viewBox="0 0 160 160" width="160" height="160" aria-hidden="true">
        <circle className="score-ring__track" cx="80" cy="80" r={radius} />
        <circle
          className="score-ring__value"
          cx="80"
          cy="80"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 80 80)"
        />
      </svg>
      <div className="score-ring__label">
        <span className="score-ring__score">{score}</span>
        <span className="score-ring__max">/ {max}</span>
      </div>
    </div>
  );
}
