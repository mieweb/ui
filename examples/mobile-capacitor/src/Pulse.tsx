import { AppLauncher } from '@capacitor/app-launcher';
import { Capacitor } from '@capacitor/core';
import { contextKey, getPulse, type FlowResult } from '@mieweb/pulse-embed';
import { Button, ChatComposer, MessagesProvider } from '@mieweb/ui';
import {
  createPulseAppCaptureAction,
  PulseDrafts,
  PulseEditor,
  PulsePlayer,
  usePulseCapture,
} from '@mieweb/ui/pulse';
import { useCallback, useEffect, useRef, useState } from 'react';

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

const labels = {
  en: {
    ready:
      'Use the camera to record and edit here, or the arrow to open the separate Pulse app.',
    privacy: 'This demo never uploads videos or sends messages.',
    loading: 'Checking PulseKit…',
    unavailable:
      'PulseKit needs the iPhone app on iOS 16.4 or later. Choose a video and tap the send arrow for a local preview.',
    failed: 'Pulse could not complete the operation.',
    missing: 'Open this demo in the iPhone app with Pulse Camera installed.',
    playback: 'Could not play this video.',
    launch: 'Open Pulse app',
    choose: 'Choose a video',
    record: 'Record video',
    add: 'Add to message',
    remove: (name: string) => `Remove ${name}`,
    keyboard: 'Dismiss keyboard',
    drop: 'Drop files here',
    note: 'Add a caption…',
    send: 'Preview message',
    drafts: 'Drafts on this device',
    empty: 'No video drafts yet.',
    retry: 'Try again',
    edit: 'Edit video',
    completed: 'Export ready. Dismiss the preview to keep just the draft.',
    canceled: 'Recording canceled.',
    closed: 'Draft saved.',
    preview: 'Local preview',
    dismiss: 'Dismiss',
  },
  es: {
    ready:
      'Usa la cámara para grabar y editar aquí o la flecha para abrir la app de Pulse.',
    privacy: 'Esta demo nunca sube vídeos ni envía mensajes.',
    loading: 'Comprobando PulseKit…',
    unavailable:
      'PulseKit requiere la app para iPhone con iOS 16.4 o posterior. Elige un vídeo y toca la flecha de envío para verlo aquí.',
    failed: 'Pulse no pudo completar la operación.',
    missing: 'Abre esta demo en la app para iPhone con Pulse Camera instalada.',
    playback: 'No se pudo reproducir este vídeo.',
    launch: 'Abrir la app de Pulse',
    choose: 'Elige un vídeo',
    record: 'Grabar vídeo',
    add: 'Añadir al mensaje',
    remove: (name: string) => `Quitar ${name}`,
    keyboard: 'Ocultar teclado',
    drop: 'Suelta los archivos aquí',
    note: 'Añade una descripción…',
    send: 'Vista previa del mensaje',
    drafts: 'Borradores en el dispositivo',
    empty: 'Aún no hay borradores.',
    retry: 'Reintentar',
    edit: 'Editar vídeo',
    completed:
      'Vídeo listo. Cierra la vista previa para conservar solo el borrador.',
    canceled: 'Grabación cancelada.',
    closed: 'Borrador guardado.',
    preview: 'Vista previa local',
    dismiss: 'Cerrar',
  },
};
type Copy = (typeof labels)['en'];

const pulse = getPulse();
const context = {
  kind: 'ui',
  id: 'demo',
  key: contextKey('ui', 'demo'),
  label: 'MIE Web UI',
};

async function prepare() {
  if (!(await pulse.isAvailable())) return false;
  await pulse.configure({
    hostName: context.label,
    uploadMode: 'file',
    policy: { allowShare: false, logs: 'off' },
    captions: { autoDownload: 'never', autoGenerate: false },
  });
  // Only a namespace for local drafts. A production host uses its signed-in user.
  await pulse.setAccount({
    serverOrigin: 'https://example.invalid',
    userId: 'demo',
  });
  return true;
}

// Configure once per WebView load, even when navigating between tabs.
let startup: Promise<boolean> | undefined;

export function Pulse({ lang }: { lang: keyof typeof labels }) {
  const t = labels[lang];
  const [state, setState] = useState<
    'loading' | 'ready' | 'unavailable' | 'failed'
  >('loading');
  useEffect(() => {
    startup ??= prepare();
    startup.then(
      (ready) => {
        // Availability can be false while the native bridge is starting.
        if (!ready) startup = undefined;
        setState(ready ? 'ready' : 'unavailable');
      },
      () => {
        startup = undefined;
        setState('failed');
      }
    );
  }, []);

  return (
    <div className="stack">
      <div className="panel stack">
        <h1>Pulse</h1>
        <p role="status">{t[state]}</p>
        <p className="muted">{t.privacy}</p>
      </div>
      {(state === 'ready' || state === 'unavailable') && (
        <MessagesProvider
          messages={lang === 'es' ? spanishCaptureMessages : undefined}
        >
          <VideoComposer t={t} ready={state === 'ready'} />
        </MessagesProvider>
      )}
    </div>
  );
}

function VideoComposer({ t, ready }: { t: Copy; ready: boolean }) {
  const [draftId, setDraftId] = useState<string>();
  const [results, setResults] = useState<FlowResult[]>([]);
  const [error, setError] = useState<'failed' | 'missing'>();
  const [caption, setCaption] = useState('');
  const [url, setUrl] = useState('');
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url]
  );

  // The promise, event and durable inbox can deliver results out of order.
  const latestEnd = useRef(new Map<string, number>());
  const onComplete = useCallback((result: FlowResult) => {
    const previous = latestEnd.current.get(result.requestId);
    if (previous !== undefined && result.endedAt <= previous) return;
    latestEnd.current.set(result.requestId, result.endedAt);
    setError(undefined);
    setResults((items) => [
      result,
      ...items.filter((item) => item.requestId !== result.requestId),
    ]);
  }, []);
  const onError = () => setError('failed');
  useEffect(() => {
    if (!ready) return;
    let active = true;
    const unsubscribe = pulse.on('flowResult', onComplete);
    pulse.pendingResults().then(
      (pending) => active && pending.forEach(onComplete),
      () => active && setError('failed')
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [ready, onComplete]);

  async function dismiss(requestId: string) {
    // Acknowledgment removes the temporary MP4. Keep it until dismissal.
    await pulse.acknowledge(requestId);
    setResults((items) => items.filter((item) => item.requestId !== requestId));
  }

  const flow = { client: pulse, onComplete, onError };
  const player = {
    'aria-label': t.preview,
    labels: { error: t.playback, retry: t.retry },
  };
  const camera = usePulseCapture({ ...flow, context, label: t.record });
  const app = createPulseAppCaptureAction({
    label: t.launch,
    disabled: camera.isOpen,
    run: async () => {
      setError(undefined);
      const url = 'pulsecam://';
      try {
        if (
          !Capacitor.isNativePlatform() ||
          !(await AppLauncher.canOpenUrl({ url })).value ||
          !(await AppLauncher.openUrl({ url })).completed
        ) {
          setError('missing');
        }
      } catch {
        setError('missing');
      }
    },
  });

  return (
    <>
      <ChatComposer
        placeholder={t.note}
        inputLabel={t.note}
        sendLabel={t.send}
        addMenuLabel={t.add}
        attachFilesLabel={t.choose}
        removeAttachmentLabel={t.remove}
        dismissKeyboardLabel={t.keyboard}
        dropFilesLabel={t.drop}
        captureRibbon={{
          defaultMode: 'docked',
          actions: ['file'],
          extraCaptures: ready ? [...camera.extraCaptures, app] : [app],
        }}
        maxAttachments={1}
        acceptedFileTypes={['video/*']}
        onSend={({ content, attachments }) => {
          setError(undefined);
          setCaption(content);
          const video = attachments?.[0];
          setUrl(video ? URL.createObjectURL(video) : '');
        }}
        onError={onError}
      />
      {error && <p role="alert">{t[error]}</p>}
      {(caption || url) && (
        <div className="panel stack">
          <p role="status" dir="auto">
            {caption}
          </p>
          {url && <PulsePlayer file={{ webUrl: url }} {...player} />}
        </div>
      )}
      {results.map((result) => (
        <section className="panel stack" key={result.requestId}>
          <p role="status">
            {t[result.status]} {result.status === 'failed' && result.error.code}
          </p>
          {result.status === 'completed' && result.mode === 'file' && (
            <PulsePlayer file={result.export} {...player} />
          )}
          <Button
            variant="outline"
            onClick={() => dismiss(result.requestId).catch(onError)}
          >
            {t.dismiss}
          </Button>
        </section>
      ))}
      {ready && (
        <section className="panel stack">
          <h2>{t.drafts}</h2>
          <PulseDrafts
            client={pulse}
            filter={{ contextKey: context.key }}
            labels={{
              list: t.drafts,
              loading: t.loading,
              empty: t.empty,
              retry: t.retry,
              error: t.failed,
            }}
            onSelect={(draft) => setDraftId(draft.id)}
          />
          {draftId && (
            <PulseEditor {...flow} draftId={draftId}>
              {t.edit}
            </PulseEditor>
          )}
        </section>
      )}
    </>
  );
}
