import { useState } from 'react';
import { progress } from './store.js';
import { bytes as size } from './FolderView.jsx';
import './progress.css';

const left = (seconds) => (seconds < 60 ? `${Math.max(1, Math.round(seconds))} seconds` : seconds < 3600 ? `${Math.ceil(seconds / 60)} minutes` : `${(seconds / 3600).toFixed(1)} hours`);

// The copy / move / delete window, as in Windows. It stays on screen whichever page is open.
export default function Progress() {
  const { job } = progress.use();
  const [small, setSmall] = useState(false);
  if (!job) return null;
  const share = job.total ? job.done / job.total : job.items ? job.itemsDone / job.items : 0;
  const complete = job.finished && !job.cancelled;
  const percent = complete ? 100 : Math.min(99, Math.floor(share * 100));
  const state = job.cancelled ? (job.finished ? 'Cancelled' : 'Cancelling…') : complete ? 'Done' : job.title;

  return (
    <div className="f-progress" role="dialog" aria-label={job.title}>
      <div className="f-progress-top">
        <strong>{state}</strong>
        <span>{percent}%</span>
        <button aria-label={small ? 'Show details' : 'Hide details'} onClick={() => setSmall(!small)}>{small ? '▴' : '▾'}</button>
      </div>
      <div className={`f-bar-track${job.cancelled ? ' stopped' : ''}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div style={{ width: `${percent}%` }} />
      </div>
      {!small && (
        <>
          <p className="f-progress-name" title={job.name}>{job.name || (job.finished ? ' ' : 'Calculating…')}</p>
          <p>Items: {job.itemsDone} of {job.items}{job.bytes && job.total > 0 ? ` · ${size(job.done)} of ${size(job.total)}` : ''}</p>
          <p>{job.bytes && job.speed > 0 && !job.finished ? `${size(Math.round(job.speed))}/s · about ${left((job.total - job.done) / job.speed)} left` : ' '}</p>
          <button className="f-progress-cancel" disabled={job.finished || job.cancelled} onClick={() => window.files.cancel()}>Cancel</button>
        </>
      )}
    </div>
  );
}
