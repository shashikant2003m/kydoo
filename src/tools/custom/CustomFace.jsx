import { memo, useEffect, useState } from 'react';
import Face, { FACES } from '../Faces.jsx';
import { FONTS, TEXT_STYLES, loadPicture, ready } from './model.js';

const two = (n) => String(n).padStart(2, '0');
const rgba = (hex, percent) => `${hex}${Math.round(percent * 2.55).toString(16).padStart(2, '0')}`;
const DATES = {
  long: { weekday: 'long', day: 'numeric', month: 'long' }, short: { weekday: 'short', day: 'numeric', month: 'short' },
  numeric: { day: '2-digit', month: '2-digit', year: 'numeric' }, full: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
  day: { weekday: 'long' },
};

export function usePicture(name, unsaved, thumb = false) {
  const [, redraw] = useState(0);
  const key = `${thumb ? 's' : 'f'}:${name}`;
  const own = name && unsaved?.name === name;
  useEffect(() => {
    let on = true;
    if (name && !own && !ready.has(key)) loadPicture(name, thumb).then(() => on && redraw((n) => n + 1));
    return () => { on = false; };
  }, [key, own]);
  return own ? (thumb ? unsaved.thumb : unsaved.data) : (name && ready.get(key)) || null;
}

// The picture layers do not change from second to second, so they are not redrawn with the clock.
const Picture = memo(function Picture({ src, fit, zoom, x, y, rotate, flip, brightness, contrast, saturate, blur, sepia, gray, hue }) {
  if (!src) return null;
  const turned = rotate % 180 !== 0;
  const scale = zoom * (1 + blur / 150); // hides the soft edges of a blurred picture
  // Only filters that do something: each one costs the graphics card.
  const filter = [
    brightness !== 100 && `brightness(${brightness}%)`, contrast !== 100 && `contrast(${contrast}%)`, saturate !== 100 && `saturate(${saturate}%)`,
    blur && `blur(${blur / 4}cqmin)`, sepia && `sepia(${sepia}%)`, gray && `grayscale(${gray}%)`, hue && `hue-rotate(${hue}deg)`,
  ].filter(Boolean).join(' ');
  return (
    <img alt="" draggable={false} decoding="sync" src={src} className={turned ? 'turned' : ''} style={{
      objectFit: fit, objectPosition: `${x}% ${y}%`, transformOrigin: `${x}% ${y}%`,
      transform: `${turned ? 'translate(-50%, -50%) ' : ''}rotate(${rotate}deg) scale(${scale * (flip ? -1 : 1)}, ${scale})`,
      filter: filter || undefined,
    }} />
  );
});

function TextClock({ style, time, h12, seconds }) {
  const d = new Date(time);
  const hh = h12 ? String(d.getHours() % 12 || 12) : two(d.getHours());
  const mm = two(d.getMinutes()), ss = two(d.getSeconds());
  const half = h12 ? (d.getHours() < 12 ? 'AM' : 'PM') : '';
  const tail = [seconds && ss, half].filter(Boolean).join(' ');
  const T = (p) => <text x="100" textAnchor="middle" dominantBaseline="central" {...p} />;
  if (style === 'Stacked') return (
    <svg className="wf" viewBox="0 0 200 200">
      <T y="55" fontSize="100">{two(Number(hh))}</T>
      <T y="142" fontSize="100" className="wf-accent">{mm}</T>
      {tail && <T y="190" fontSize="15">{tail}</T>}
    </svg>
  );
  const thin = style === 'Thin';
  return (
    <svg className="wf" viewBox="0 0 200 96">
      <T y="42" fontSize={thin ? 70 : 74} style={{ fontWeight: thin ? 200 : 700 }}>{hh}:{mm}</T>
      {tail && <T y="86" fontSize="14" className="wf-accent">{tail}</T>}
    </svg>
  );
}

// Draws one face into whatever box it is given. Sizes are relative to the box, so a preview matches full screen.
// wallSrc: a small copy is enough for the blurred wallpaper.
export default function CustomFace({ face: f, src, wallSrc = src, time, className = '', onDrag }) {
  const gradient = `linear-gradient(150deg, ${f.wallColor}, ${f.wallColor2})`;
  const spec = FACES.find((x) => x.name === f.style);
  const date = f.date !== 'none' && new Date(time).toLocaleDateString(undefined, DATES[f.date]);
  const effect = { shadow: 'drop-shadow(0 .5cqmin 1.2cqmin #000b)', glow: `drop-shadow(0 0 1.5cqmin ${f.accent})`, outline: 'drop-shadow(1px 0 0 #000) drop-shadow(-1px 0 0 #000) drop-shadow(0 1px 0 #000) drop-shadow(0 -1px 0 #000)', none: 'none' }[f.effect];
  const grab = (kind) => (onDrag ? { onPointerDown: (e) => onDrag(e, kind), className: `cf-item drag ${kind}`, title: 'Drag to move' } : { className: `cf-item ${kind}` });
  const line = (kind, text, color, size, x, y) => text && (
    <div {...grab(kind)} style={{ left: `${x}%`, top: `${y}%`, color, fontSize: `${size}cqmin`, fontFamily: FONTS[f.font], filter: effect }}>{text}</div>
  );

  return (
    <div className={`cf cf-${f.shape} ${className}`} style={{ background: gradient }}>
      {f.shape !== 'screen' && (
        <div className="cf-wall">
          {f.wall === 'blur' && wallSrc && <img alt="" src={wallSrc} />}
          {f.wall === 'color' && <i style={{ background: f.wallColor }} />}
        </div>
      )}
      <div className="cf-face" style={f.shape === 'screen' ? undefined : { border: `${f.ringWidth / 2}cqmin solid ${f.ring}` }}>
        <div className="cf-photo" style={{ background: gradient }}><Picture src={src} fit={f.fit} zoom={f.zoom} x={f.x} y={f.y} rotate={f.rotate} flip={f.flip} brightness={f.brightness} contrast={f.contrast} saturate={f.saturate} blur={f.blur} sepia={f.sepia} gray={f.gray} hue={f.hue} /></div>
        {f.tintAmount > 0 && <div className="cf-shade" style={{ background: rgba(f.tint, f.tintAmount) }} />}
        {f.vignette > 0 && <div className="cf-shade" style={{ background: `radial-gradient(circle, transparent 45%, ${rgba('#000000', f.vignette)} 100%)` }} />}
        <div {...grab('clock')} style={{
          left: `${f.cx}%`, top: `${f.cy}%`, width: `${f.size}cqmin`, opacity: f.opacity / 100, filter: effect,
          '--c': f.color, '--h': f.hands, '--a': f.accent, '--font': FONTS[f.font],
        }}>
          <div className={`cf-plate ${f.plate}`} style={f.plate === 'none' ? undefined : { background: rgba(f.plateColor, f.plateAmount), backdropFilter: f.plateBlur ? `blur(${f.plateBlur / 4}cqmin)` : undefined }}>
            {TEXT_STYLES.includes(f.style) || !spec
              ? <TextClock style={f.style} time={time} h12={f.h12} seconds={f.seconds} />
              : <Face face={spec} time={time} h12={f.h12} seconds={f.seconds} />}
          </div>
        </div>
        {line('date', date, f.dateColor, f.dateSize, f.dx, f.dy)}
        {line('text', f.text, f.textColor, f.textSize, f.tx, f.ty)}
      </div>
    </div>
  );
}
