// d: dial, t: ticks, n: numerals, h: hands, bg: fill. k: non-analog kind.
export const FACES = Object.entries({
  Classic: { t: 'all', n: 'all' }, Minimal: { t: 'quarters', d: 'none' }, Roman: { n: 'roman', d: 'double', t: 'all' },
  Station: { t: 'all', h: 'block', bg: 'paper' }, Pilot: { n: 'all', t: 'all', h: 'arrow', bg: 'dark' }, Diver: { t: 'dots', h: 'pop', d: 'bezel', bg: 'dark' },
  Square: { d: 'square', t: 'hours', n: 'quarters' }, Octagon: { d: 'octagon', t: 'hours', h: 'arrow' }, Bauhaus: { n: 'quarters', h: 'pop', t: 'none' },
  Accent: { bg: 'tint', t: 'hours' }, Paper: { bg: 'paper', n: 'roman', h: 'needle' }, Midnight: { bg: 'dark', t: 'dots' },
  Dress: { t: 'hours', h: 'needle', d: 'double' }, Numbers: { n: 'all', d: 'none', h: 'needle' }, Sport: { d: 'bezel', n: 'quarters', t: 'all', h: 'block' },
  Cushion: { d: 'square', bg: 'tint', t: 'dots', h: 'pop' }, Ghost: { d: 'none', t: 'dots' }, Chrono: { t: 'all', h: 'arrow', sub: true, d: 'double' },
  Digital: { k: 'digital' }, Neon: { k: 'neon' }, Flip: { k: 'flip' }, Binary: { k: 'binary' }, Words: { k: 'words' }, Rings: { k: 'rings' },
}).map(([name, spec]) => ({ name, ...spec }));

const ROMAN = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
const WORDS = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'];
const PAST = ['', 'five past', 'ten past', 'quarter past', 'twenty past', 'twenty-five past', 'half past', 'twenty-five to', 'twenty to', 'quarter to', 'ten to', 'five to'];
const pad = (v) => String(v).padStart(2, '0');
const at = (r, turn) => [100 + r * Math.sin(turn * 2 * Math.PI), 100 - r * Math.cos(turn * 2 * Math.PI)];
const Text = ({ x = 100, y, size, children, ...p }) => <text x={x} y={y} fontSize={size} textAnchor="middle" dominantBaseline="central" {...p}>{children}</text>;
const Arc = ({ r, part, w = 8 }) => (
  <g transform="rotate(-90 100 100)" fill="none" strokeWidth={w}>
    <circle cx="100" cy="100" r={r} className="wf-track" />
    <circle cx="100" cy="100" r={r} className="wf-arc" pathLength="1" strokeDasharray={`${part} 1`} />
  </g>
);

function Hand({ turn, len, w, type, cls = '' }) {
  return (
    <g transform={`rotate(${turn * 360} 100 100)`} className={`wf-hand ${cls}`}>
      {type === 'arrow' ? <path d={`M${100 - w} 108 L${100 - w / 2} ${112 - len} L100 ${100 - len} L${100 + w / 2} ${112 - len} L${100 + w} 108Z`} />
        : <line x1="100" y1={type === 'needle' ? 118 : 108} x2="100" y2={100 - len} strokeWidth={type === 'needle' ? w / 2 : type === 'block' ? w * 1.5 : w} strokeLinecap={type === 'block' ? 'butt' : 'round'} />}
      {type === 'pop' && <circle cx="100" cy={108 - len} r={w} />}
    </g>
  );
}

export default function Face({ face, time, h12, seconds = true }) {
  const date = new Date(time);
  const H = date.getHours(), M = date.getMinutes(), S = date.getSeconds();
  const sec = S + date.getMilliseconds() / 1000;
  const hh = pad(h12 ? H % 12 || 12 : H), mm = pad(M), ss = pad(S);
  const half = h12 ? (H < 12 ? 'AM' : 'PM') : '';
  const { k, d = 'circle', t, n, h, bg, sub } = face;
  let body;

  if (k === 'digital' || k === 'neon') body = (
    <g className={k === 'neon' ? 'wf-neon' : ''}>
      {k === 'neon' && <circle cx="100" cy="100" r="94" fill="none" className="wf-arc" strokeWidth="2" />}
      <Text y={96} size={54}>{hh}:{mm}</Text><Text y={136} size={20} className="wf-accent">{seconds && ss} {half}</Text>
    </g>
  );
  else if (k === 'flip') body = (seconds ? [hh, mm, ss] : [hh, mm]).map((v, i) => (
    <g key={i} transform={seconds ? undefined : 'translate(33 0)'}>
      <rect x={6 + i * 65} y="66" width="58" height="68" rx="8" className="wf-card" />
      <Text key={v} x={35 + i * 65} y={101} size={38} className="wf-flip">{v}</Text>
      <line x1={6 + i * 65} x2={64 + i * 65} y1="100" y2="100" className="wf-split" />
    </g>
  ));
  else if (k === 'binary') body = [...`${pad(H)}${mm}${seconds ? ss : ''}`].map((digit, col) => [8, 4, 2, 1].map((bit, row) => (
    <circle key={`${col}-${bit}`} cx={(seconds ? 28 : 55) + col * 27 + Math.floor(col / 2) * 4} cy={52 + row * 32} r="11" className={Number(digit) & bit ? 'wf-on' : 'wf-off'} />
  )));
  else if (k === 'words') {
    const step = Math.round((M + S / 60) / 5);
    const hour = WORDS[(H + (step > 6 ? 1 : 0)) % 12];
    const phrase = step % 12 === 0 ? [hour, 'o’clock'] : [...PAST[step].split(' '), hour];
    body = [<Text key="it" y={48} size={15} className="wf-soft">it is about</Text>,
      ...phrase.map((word, i) => <Text key={word + i} y={82 + i * 30} size={26} className={word === hour ? 'wf-accent' : ''}>{word}</Text>)];
  } else if (k === 'rings') body = (
    <>
      {seconds && <Arc r={88} part={sec / 60} w={6} />}<Arc r={74} part={(M + sec / 60) / 60} /><Arc r={58} part={((H % 12) + M / 60) / 12} w={12} />
      <Text y={100} size={24}>{hh}:{mm}</Text>
    </>
  );
  else body = (
    <>
      {d === 'square' ? <rect x="6" y="6" width="188" height="188" rx="42" className="wf-dial" />
        : d === 'octagon' ? <path d="M62 5H138L195 62V138L138 195H62L5 138V62Z" className="wf-dial" />
        : d !== 'none' && <circle cx="100" cy="100" r="96" className="wf-dial" />}
      {d === 'double' && <circle cx="100" cy="100" r="90" className="wf-rim" />}
      {d === 'bezel' && <circle cx="100" cy="100" r="92" className="wf-bezel" />}
      {t !== 'none' && Array.from({ length: 60 }, (_, i) => {
        const big = i % 5 === 0;
        if ((t !== 'all' && !big) || (t === 'quarters' && i % 15)) return null;
        const [x, y] = at(84, i / 60);
        if (t === 'dots') return <circle key={i} cx={x} cy={y} r={i % 15 ? 2.5 : 4.5} className="wf-mark" />;
        const [a, b] = at(big ? 76 : 81, i / 60);
        return <line key={i} x1={x} y1={y} x2={a} y2={b} className="wf-tick" strokeWidth={big ? 3 : 1} />;
      })}
      {n && ROMAN.map((roman, i) => {
        if (n === 'quarters' && i % 3) return null;
        const [x, y] = at(t === 'all' || t === 'hours' || !t ? 64 : 72, i / 12);
        return <Text key={i} x={x} y={y} size={n === 'roman' ? 12 : 16}>{n === 'roman' ? roman : i || 12}</Text>;
      })}
      {sub && <g className="wf-soft"><circle cx="100" cy="138" r="18" className="wf-rim" /><Text y={138} size={13}>{date.getDate()}</Text></g>}
      <Hand turn={((H % 12) + M / 60) / 12} len={46} w={7} type={h} />
      <Hand turn={(M + sec / 60) / 60} len={70} w={5} type={h} />
      {seconds && <Hand turn={sec / 60} len={78} w={2} type={h === 'pop' ? 'pop' : 'needle'} cls="wf-second" />}
      <circle cx="100" cy="100" r="5" className="wf-on" />
    </>
  );
  return <svg className={`wf ${bg ? `wf-${bg}` : ''}`} viewBox="0 0 200 200" role="img" aria-label={`${face.name} face, ${hh}:${mm} ${half}`}>{body}</svg>;
}
