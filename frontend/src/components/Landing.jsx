import Hero from './Hero.jsx';
import Sections from './Sections.jsx';
import { Logo } from './ui.jsx';
import { useHeaderScroll } from '../useHeaderScroll.js';

const LINKS = [
  ['how', 'How it works'],
  ['sources', 'Sources'],
  ['example', 'Example'],
  ['faq', 'FAQ'],
];

export default function Landing({ onNavigate, onAsk }) {
  const stuck = useHeaderScroll();
  const top = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  return (
    <div className="public">
      <header className={`header${stuck ? ' is-stuck' : ''}`}>
        <div className="header-shell">
          <button className="plain brand" onClick={top} aria-label="Medora home"><Logo /></button>
          <nav className="public-links" aria-label="Page sections">
            {LINKS.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
          </nav>
          <nav className="nav nav-public" aria-label="Account">
            <button className="btn" onClick={() => onNavigate('/login')}>Log in</button>
            <button className="btn btn-solid" onClick={() => onNavigate('/register')}>Register</button>
          </nav>
        </div>
      </header>

      <Hero onSubmit={onAsk} />
      <Sections onSubmit={onAsk} />

      <section className="public-cta" aria-labelledby="cta-title">
        <h2 id="cta-title">Ask your first clinical question</h2>
        <p>Create an account and add your Gemini API key to start searching.</p>
        <button className="btn btn-cy" onClick={() => onNavigate('/register')}>Register</button>
      </section>

      <footer className="public-foot">
        <Logo />
        <small>© {new Date().getFullYear()} Medora</small>
      </footer>
    </div>
  );
}
