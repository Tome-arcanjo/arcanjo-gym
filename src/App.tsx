import { useEffect, useState } from 'react';
import { Today } from './pages/Today';
import { Checklist } from './pages/Checklist';
import { Workouts } from './pages/Workouts';
import { Exercises } from './pages/Exercises';
import { Report } from './pages/Report';
import { Data } from './pages/Data';

const TABS = [
  { id: 'hoje', label: 'Hoje' },
  { id: 'checklist', label: 'Checklist' },
  { id: 'treinos', label: 'Treinos' },
  { id: 'exercicios', label: 'Exercícios' },
  { id: 'relatorio', label: 'Relatório' },
] as const;

const VALID = new Set<string>([...TABS.map((t) => t.id), 'dados']);
const readHash = () => location.hash.replace('#', '');

export default function App() {
  const [tab, setTab] = useState(() => (VALID.has(readHash()) ? readHash() : 'hoje'));

  useEffect(() => {
    // ignora âncoras que não são abas (ex.: #main do link de acessibilidade)
    const onHash = () => VALID.has(readHash()) && setTab(readHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const goTo = (id: string) => {
    location.hash = id;
    window.scrollTo(0, 0);
  };

  return (
    <>
      <a className="skip-link" href="#main">
        Pular para o conteúdo
      </a>
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#hoje">
            ARCANJO<span>GYM</span>
          </a>
          <nav className="nav" aria-label="Principal">
            {TABS.map((t) => (
              <a key={t.id} href={`#${t.id}`} className="nav-link" aria-current={tab === t.id ? 'page' : undefined}>
                {t.label}
              </a>
            ))}
          </nav>
          <a href="#dados" className="nav-link nav-data" aria-current={tab === 'dados' ? 'page' : undefined}>
            Dados
          </a>
        </div>
      </header>

      <main id="main" className="container">
        {tab === 'hoje' && <Today goTo={goTo} />}
        {tab === 'checklist' && <Checklist />}
        {tab === 'treinos' && <Workouts />}
        {tab === 'exercicios' && <Exercises />}
        {tab === 'relatorio' && <Report />}
        {tab === 'dados' && <Data />}
      </main>
    </>
  );
}
