// A different look for each kind of item.
import { useEffect, useState } from 'react';

const KINDS = [
  ['PDF', '#e5484d', /^pdf$/], ['DOC', '#2b6cd4', /^(docx?|odt|rtf)$/], ['XLS', '#1f8a4c', /^(xlsx?|ods|csv)$/], ['PPT', '#d9622b', /^(pptx?|odp)$/],
  ['IMG', '#8b5cf6', /^(png|jpe?g|gif|webp|bmp|svg|heic)$/], ['VID', '#db2777', /^(mp4|mkv|avi|mov|webm|wmv)$/], ['♪', '#0891b2', /^(mp3|wav|flac|m4a|ogg|aac)$/],
  ['ZIP', '#b7791f', /^(zip|rar|7z|tar|gz)$/], ['</>', '#475569', /^(c|cpp|h|java|kt|py|js|jsx|ts|tsx|html|css|json|sql|php|rs|go|sh)$/],
  ['TXT', '#64748b', /^(txt|md|log)$/], ['EXE', '#111827', /^(exe|msi|bat|cmd|apk)$/],
];
export const extension = (name) => (name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '');
export const typeName = (item) => {
  if (item.dir) return 'File folder';
  const ext = extension(item.name);
  return ext ? `${ext.toUpperCase()} file` : 'File';
};

const thumbs = new Map(); // small previews of pictures, remembered until the file changes
function useThumb(item) {
  const picture = !item.dir && item.modified > 0 && /^(png|jpe?g|gif|webp|bmp)$/.test(extension(item.name));
  const key = `${item.path}|${item.modified}`;
  const [src, setSrc] = useState(() => thumbs.get(key));
  useEffect(() => {
    setSrc(thumbs.get(key));
    if (!picture || thumbs.has(key)) return;
    let on = true;
    window.files.thumb(item.path).then((value) => {
      thumbs.set(key, value);
      if (thumbs.size > 300) thumbs.delete(thumbs.keys().next().value);
      if (on) setSrc(value);
    }, () => {});
    return () => { on = false; };
  }, [key]);
  return src;
}

function useAppIcon(item) {
  const program = !item.dir && item.modified > 0 && /^(exe|lnk|msi)$/.test(extension(item.name)) && window.files.isWindows;
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let on = true;
    setSrc(null);
    if (program) window.files.icon(item.path).then((value) => on && setSrc(value), () => {});
    return () => { on = false; };
  }, [item.path, item.modified]);
  return src;
}

export default function Icon({ item }) {
  const picture = useThumb(item), program = useAppIcon(item);
  const src = picture || program;
  if (src) return <img className={`f-icon ${picture ? 'thumb' : ''}`} src={src} alt="" draggable={false} />;
  if (item.dir) return (
    <svg className="f-icon" viewBox="0 0 48 48" aria-hidden="true">
      <path d="M4 10a3 3 0 013-3h11l5 5h18a3 3 0 013 3v4H4z" fill="#d99a1f" />
      <path d="M4 17h40v21a3 3 0 01-3 3H7a3 3 0 01-3-3z" fill="#f7c948" />
    </svg>
  );
  const [label, colour] = KINDS.find(([, , match]) => match.test(extension(item.name))) || ['', '#94a3b8'];
  return (
    <svg className="f-icon" viewBox="0 0 48 48" aria-hidden="true">
      <path d="M10 4h20l10 10v28a2 2 0 01-2 2H10a2 2 0 01-2-2V6a2 2 0 012-2z" fill="#fff" stroke="#9aa3b2" />
      <path d="M30 4v10h10z" fill="#d5dbe5" />
      <rect x="5" y="24" width="30" height="14" rx="3" fill={colour} />
      <text x="20" y="31.5" fontSize="9" fontWeight="700" fill="#fff" textAnchor="middle" dominantBaseline="central">{label}</text>
    </svg>
  );
}
