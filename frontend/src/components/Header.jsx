import { Icon, Logo } from './ui.jsx';
import ProfileMenu from './ProfileMenu.jsx';
import ExploreMenu from './ExploreMenu.jsx';
import { useHeaderScroll } from '../useHeaderScroll.js';

export default function Header({ onNew, onDrawer, savedCount, inWork, drawer, onSection }) {
  const stuck = useHeaderScroll();

  return (
    <header className={`header${stuck ? ' is-stuck' : ''}`}>
      <div className="header-shell">
        <button className="plain brand" onClick={onNew} aria-label="Medora home"><Logo /></button>
        <span className="tagline">Clinical Agentic System</span>
        <nav className="nav" aria-label="Main">
          <ExploreMenu onSelect={onSection} />
          <button className={`btn ${inWork ? 'btn-solid' : ''}`} onClick={onNew} aria-label="New research">
            <Icon name="plus" size={16} /> <span className="hide-sm">New research</span>
          </button>
          <button
            className={`btn ${drawer === 'history' ? 'active' : ''}`}
            onClick={() => onDrawer('history')}
            aria-label="History"
            aria-current={drawer === 'history' ? 'page' : undefined}
          >
            <Icon name="clock" size={16} /> <span className="hide-sm">History</span>
          </button>
          <ProfileMenu savedCount={savedCount} onSaved={() => onDrawer('saved')} />
        </nav>
      </div>
    </header>
  );
}
