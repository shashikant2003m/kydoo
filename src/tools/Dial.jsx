// The 60-mark dial shared by the clock, stopwatch and timer.
const TICKS = Array.from({ length: 60 }, (_, i) => i);
const R = 76;
const ARC = 2 * Math.PI * R;

export default function Dial({ progress, lit = 0, children, hands, className = '' }) {
  return (
    <div className={`t-dial ${className}`}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle className="face" cx="100" cy="100" r="97" />
        {TICKS.map((i) => (
          <line key={i} className={`${i % 5 ? 'tick' : 'tick big'} ${i < lit ? 'lit' : ''}`}
            x1="100" x2="100" y1="8" y2={i % 5 ? 13 : 18} transform={`rotate(${i * 6} 100 100)`} />
        ))}
        {progress !== undefined && (
          <>
            <circle className="track" cx="100" cy="100" r={R} />
            <circle className="arc" cx="100" cy="100" r={R} transform="rotate(-90 100 100)"
              strokeDashoffset={(1 - progress) * ARC}
              style={{ strokeDasharray: ARC, opacity: progress > 0.001 ? 1 : 0 }} />
          </>
        )}
        {hands}
      </svg>
      {children && <div className="t-dial-text">{children}</div>}
    </div>
  );
}

export function Hands({ time }) {
  const d = new Date(time);
  const s = d.getSeconds();
  const m = d.getMinutes() + s / 60;
  const h = (d.getHours() % 12) + m / 60;
  const hand = (name, angle, length, tail = 10) => (
    <line className={`hand ${name}`} x1="100" y1={100 + tail} x2="100" y2={100 - length} transform={`rotate(${angle} 100 100)`} />
  );
  return (
    <>
      {hand('hour', h * 30, 44)}
      {hand('minute', m * 6, 64)}
      {hand('second', s * 6, 72, 18)}
      <circle className="pin" cx="100" cy="100" r="4.5" />
    </>
  );
}
