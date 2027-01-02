import type { ReactNode } from 'react';
import { MessagesProvider } from '@mieweb/ui';

const spanishCaptureMessages = {
  labels: {
    'Record and capture': 'Grabar y capturar',
    Record: 'Grabar',
    'Record:': 'Grabar:',
    Capture: 'Capturar',
    'Capture:': 'Capturar:',
    'More capture actions': 'Más opciones de captura',
    'Dock capture ribbon': 'Fijar barra de captura',
    'Undock capture ribbon': 'Desanclar barra de captura',
    'No capture files attached': 'No se adjuntó ningún archivo',
    'Capture files attached: {count}': 'Archivos adjuntos: {count}',
    Attached: 'Adjunto',
    'Could not complete the video request. Try again.':
      'No se pudo procesar el vídeo. Inténtalo de nuevo.',
  },
};

export function CaptureMessages({
  lang,
  children,
}: {
  lang: 'en' | 'es';
  children: ReactNode;
}) {
  return (
    <MessagesProvider
      messages={lang === 'es' ? spanishCaptureMessages : undefined}
    >
      {children}
    </MessagesProvider>
  );
}
