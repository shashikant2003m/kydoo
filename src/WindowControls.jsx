const BUTTONS = [
  ['min', 'Minimise', 'M2 6h8', 'minimize'],
  ['max', 'Maximise', 'M2.5 2.5h7v7h-7z', 'maximize'],
  ['close', 'Close', 'M2.5 2.5l7 7M9.5 2.5l-7 7', 'close'],
];

// One set of buttons for every window; controls.css gives each theme its own look.
export default function WindowControls() {
  return (
    <div className="controls">
      {BUTTONS.map(([kind, label, path, action]) => (
        <button key={kind} className={kind} aria-label={label} title={label} onClick={() => window.win[action]()}>
          <i><svg viewBox="0 0 12 12" aria-hidden="true"><path d={path} /></svg></i>
        </button>
      ))}
    </div>
  );
}
