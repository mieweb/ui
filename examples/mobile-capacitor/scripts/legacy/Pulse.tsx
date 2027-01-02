// An older UI revision cannot exercise Pulse actions it doesn't export.
export function Pulse({ lang }: { lang: 'en' | 'es' }) {
  return (
    <section className="panel stack">
      <h1>Pulse</h1>
      <p role="status">
        {lang === 'es'
          ? 'Esta versión de MIE UI no incluye las dos acciones de Pulse.'
          : 'This MIE UI revision does not include both Pulse actions.'}
      </p>
    </section>
  );
}
