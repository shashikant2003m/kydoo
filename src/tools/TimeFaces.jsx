import { memo, useEffect, useId, useState } from 'react';

export const TIME_FACES = ['Ring', 'Bold', 'Segments', 'Dots', 'Pie', 'Liquid', 'Bar', 'Digital', 'Neon', 'Flip'];

export const TIMER_FACES = [...TIME_FACES, 'Hourglass'];

export function useTimeFace(key, list = TIME_FACES) {
  const [face, setFace] = useState(() => (list.includes(localStorage.getItem(key)) ? localStorage.getItem(key) : 'Ring'));
  useEffect(() => localStorage.setItem(key, face), [face]);
  const step = (by) => setFace((f) => list[(list.indexOf(f) + by + list.length) % list.length]);
  return [face, setFace, step];
}

const Circle = ({ r, w, cls, part }) => (
  <circle cx="100" cy="100" r={r} fill="none" strokeWidth={w} className={cls} transform="rotate(-90 100 100)"
    {...(part !== undefined && { pathLength: 1, strokeDasharray: `${part} 1`, opacity: part > 0 ? 1 : 0 })} />
);

// text is the formatted time; part (0 to 1) drives the ring, bar or fill
export default function TimeFace({ face, text, part, sub = '', className = '', running = false }) {
  const id = useId().replace(/:/g, '');
  const p = Math.max(0, Math.min(1, part || 0));
  const size = Math.min(44, 270 / text.length);
  const label = (y, s = size) => <text x="100" y={y} fontSize={s} textAnchor="middle" dominantBaseline="central">{text}</text>;
  const marks = (count, r, draw) => Array.from({ length: count }, (_, i) => {
    const a = (i / count) * 2 * Math.PI;
    return draw(i, 100 + r * Math.sin(a), 100 - r * Math.cos(a), i / count < p ? 'wf-on' : 'wf-off');
  });
  let art, y = 100;
  if (face === 'Ring' || face === 'Bold') {
    const w = face === 'Bold' ? 18 : 6;
    art = <><Circle r={86} w={w} cls="wf-track" /><Circle r={86} w={w} cls="wf-arc" part={p} /></>;
  } else if (face === 'Segments') art = marks(48, 86, (i, x, cy, c) => <rect key={i} x={x - 3} y={cy - 9} width="6" height="18" rx="3" className={c} transform={`rotate(${i * 7.5} ${x} ${cy})`} />);
  else if (face === 'Dots') art = marks(30, 86, (i, x, cy, c) => <circle key={i} cx={x} cy={cy} r="5.5" className={c} />);
  else if (face === 'Pie') art = <><Circle r={90} w={2} cls="wf-track" /><g opacity=".28"><Circle r={44} w={88} cls="wf-arc wf-flat" part={p} /></g></>;
  else if (face === 'Liquid') art = (
    <>
      <clipPath id={id}><circle cx="100" cy="100" r="90" /></clipPath>
      <g clipPath={`url(#${id})`} opacity=".35">
        <g style={{ transform: `translateY(${190 - 180 * p}px)` }}><path className="wf-on wf-wave" d="M-100 0q25-9 50 0t50 0t50 0t50 0t50 0t50 0V200H-100Z" /></g>
      </g>
      <Circle r={90} w={3} cls="wf-arc" />
    </>
  );
  else if (face === 'Bar') { y = 88; art = <><rect x="16" y="128" width="168" height="10" rx="5" className="wf-off" /><rect x="16" y="128" width={168 * p} height="10" rx="5" className="wf-on" /></>; }
  else if (face === 'Hourglass') {
    const glass = 'M52 16H148C148 56 108 68 103 84C108 100 148 112 148 152H52C52 112 92 100 97 84C92 68 52 56 52 16Z';
    y = 176;
    art = (
      <>
        <clipPath id={id}><path d={glass} /></clipPath>
        <g clipPath={`url(#${id})`} className="wf-sand">
          <rect x="50" y={84 - 64 * p} width="100" height={64 * p} />
          <path d={`M50 152V${152 - 40 * (1 - p)}Q100 ${152 - 84 * (1 - p)} 150 ${152 - 40 * (1 - p)}V152Z`} />
        </g>
        {running && p > 0 && <line x1="100" y1="82" x2="100" y2="152" className="wf-stream" />}
        <path d={glass} className="wf-glass" />
        <path d="M42 12H158M42 156H158" className="wf-cap" />
      </>
    );
  }
  else if (face === 'Flip') {
    const parts = text.split(/[:.]/), w = 192 / parts.length;
    art = parts.map((v, i) => (
      <g key={i}>
        <rect x={6 + i * w} y="68" width={w - 6} height="60" rx="8" className="wf-card" />
        <text key={i === parts.length - 1 && text.includes('.') ? 'fast' : v} x={3 + i * w + w / 2} y="99" fontSize={Math.min(36, w * 0.6)} textAnchor="middle" dominantBaseline="central" className="wf-flip">{v}</text>
        <line x1={6 + i * w} x2={i * w + w} y1="98" y2="98" className="wf-split" />
      </g>
    ));
  }
  return (
    <div className={`wf-main ${className}`}>
      <svg className={`wf${face === 'Neon' ? ' wf-neon' : ''}`} viewBox="0 0 200 200" role="img" aria-label={`${text} ${sub}`}>
        {art}
        {face === 'Neon' && <Circle r={92} w={2} cls="wf-arc" part={p} />}
        {face !== 'Flip' && label(y, face === 'Digital' || face === 'Neon' ? size * 1.2 : face === 'Hourglass' ? Math.min(28, size) : size)}
        <text x="100" y={face === 'Bar' ? 156 : face === 'Hourglass' ? 197 : 142} fontSize="10" textAnchor="middle" className="wf-soft">{sub}</text>
      </svg>
    </div>
  );
}

export const TimeFacePicker = memo(({ face, onPick, list = TIME_FACES }) => (
  <div className="t-panel">
    <h3>Faces</h3>
    <div className="wf-grid">
      {list.map((f) => (
        <button key={f} aria-pressed={f === face} onClick={() => onPick(f)}>
          <TimeFace face={f} text="25:00" part={0.65} /><small>{f}</small>
        </button>
      ))}
    </div>
  </div>
));
