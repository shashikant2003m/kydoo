import './migrate.js';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './style.css';
import './board.css';
import './skins.css';
import './controls.css';
// Files dropped where nothing accepts them are ignored.
for (const type of ['dragover', 'drop']) addEventListener(type, (e) => { if (!e.target.closest?.('input, textarea')) e.preventDefault(); });
createRoot(document.getElementById('root')).render(<App />);
