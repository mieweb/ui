import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { BookOpen, Moon, PanelsTopLeft, Sun, Video } from 'lucide-react';
import {
  ThemeProvider,
  useThemeContext,
} from '@mieweb/ui/components/ThemeProvider';
import { useKeyboardInset } from '@mieweb/ui/hooks';
import '@mieweb/ui/styles.css';
import '@mieweb/ui/brands/mieweb.css';
import '@mieweb/ui/kerebron.css';
import './styles.css';
import { Playground } from './Playground';

const Pulse = lazy(() =>
  import('./Pulse').then(({ Pulse }) => ({ default: Pulse }))
);
const bundled = import.meta.env.MODE === 'catalog';
const labels = {
  en: {
    navigation: 'Views',
    form: 'Playground',
    language: 'Change language to Spanish',
    dark: 'Dark mode',
    rtl: 'Right-to-left layout',
    browser: 'Browser',
    loading: 'Loading…',
  },
  es: {
    navigation: 'Vistas',
    form: 'Formulario',
    language: 'Cambiar idioma a inglés',
    dark: 'Modo oscuro',
    rtl: 'De derecha a izquierda',
    browser: 'Navegador',
    loading: 'Cargando…',
  },
};

function currentView() {
  if (bundled && location.hash === '#storybook') return 'storybook';
  return location.hash === '#pulse' ? 'pulse' : 'playground';
}

function App() {
  const [view, setView] = useState(currentView);
  const [lang, setLang] = useState<'en' | 'es'>('en');
  const [rtl, setRTL] = useState(false);
  const { resolvedTheme, setTheme } = useThemeContext();
  const dark = resolvedTheme === 'dark';
  const t = labels[lang];
  const platform = Capacitor.isNativePlatform() ? 'iOS WebView' : t.browser;
  useKeyboardInset();
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  }, [lang, rtl]);
  useEffect(() => {
    const change = () => setView(currentView());
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  useEffect(() => {
    // Native resize changes the WebView bounds. Safari resizes only the
    // visual viewport. Bring the active field into the remaining space.
    const reveal = () => {
      const field = document.activeElement;
      if (field?.matches('input, textarea, [contenteditable="true"]')) {
        field.scrollIntoView({ block: 'nearest' });
      }
    };
    window.visualViewport?.addEventListener('resize', reveal);
    return () => window.visualViewport?.removeEventListener('resize', reveal);
  }, []);

  return (
    <div className="shell">
      <nav aria-label={t.navigation}>
        <a
          href="#playground"
          aria-current={view === 'playground' ? 'page' : undefined}
        >
          <PanelsTopLeft aria-hidden size={18} />
          {t.form}
        </a>
        {bundled && (
          <a
            href="#storybook"
            aria-current={view === 'storybook' ? 'page' : undefined}
          >
            <BookOpen aria-hidden size={18} />
            Storybook
          </a>
        )}
        <a href="#pulse" aria-current={view === 'pulse' ? 'page' : undefined}>
          <Video aria-hidden size={18} />
          Pulse
        </a>
      </nav>
      {view === 'storybook' ? (
        <iframe
          data-mobile-catalog=""
          title="Storybook"
          src="./storybook.html?path=/story/text-inputs-textarea--default"
        />
      ) : null}
      <main hidden={view === 'storybook'}>
        <div className="tools">
          <p className="eyebrow">MIE UI · {platform}</p>
          <button
            onClick={() => setLang(lang === 'en' ? 'es' : 'en')}
            aria-label={t.language}
          >
            {lang === 'en' ? 'ES' : 'EN'}
          </button>
          <button
            onClick={() => setRTL(!rtl)}
            aria-label={t.rtl}
            aria-pressed={rtl}
          >
            RTL
          </button>
          <button
            onClick={() => setTheme(dark ? 'light' : 'dark')}
            aria-label={t.dark}
            aria-pressed={dark}
          >
            {dark ? (
              <Sun aria-hidden size={18} />
            ) : (
              <Moon aria-hidden size={18} />
            )}
          </button>
        </div>
        <div hidden={view !== 'playground'}>
          <Playground lang={lang} />
        </div>
        {view === 'pulse' && (
          <Suspense fallback={<p role="status">{t.loading}</p>}>
            <Pulse lang={lang} />
          </Suspense>
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <ThemeProvider>
    <App />
  </ThemeProvider>
);
