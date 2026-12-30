import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui.jsx';

export const SECTION_LINKS = [
  { id: 'how', label: 'How it works', icon: 'layers' },
  { id: 'sources', label: 'Sources', icon: 'search' },
  { id: 'example', label: 'Example', icon: 'eye' },
  { id: 'faq', label: 'FAQ', icon: 'help' },
];

export default function ExploreMenu({ onSelect }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  // close the menu when clicking outside it or pressing Escape
  useEffect(() => {
    if (!open) return;
    const onClick = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const choose = (id) => {
    setOpen(false);
    onSelect?.(id);
  };

  return (
    <div className="explore" ref={box}>
      <button
        type="button"
        className={`btn explore-btn${open ? ' active' : ''}`}
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Explore sections"
      >
        <Icon name="compass" size={16} />
        <span className="hide-sm">Explore</span>
        <span className="explore-caret"><Icon name="chevron" size={14} /></span>
      </button>

      {open && (
        <div className="menu explore-menu" role="menu" aria-label="Explore sections">
          {SECTION_LINKS.map((item) => (
            <button key={item.id} type="button" role="menuitem" onClick={() => choose(item.id)}>
              <Icon name={item.icon} size={16} /> {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
