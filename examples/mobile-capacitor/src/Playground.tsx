import { useState } from 'react';
import { ArrowRight, Check, FileText } from 'lucide-react';
import { Button } from '@mieweb/ui/components/Button';
import { Input } from '@mieweb/ui/components/Input';
import { Select } from '@mieweb/ui/components/Select';
import { Textarea } from '@mieweb/ui/components/Textarea';
import {
  Modal,
  ModalBody,
  ModalClose,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from '@mieweb/ui/components/Modal';

const labels = {
  en: {
    heading: 'New note',
    title: 'Title',
    placeholder: 'Give your note a title',
    category: 'Category',
    options: ['Observation', 'Question', 'Follow-up'],
    notes: 'Notes',
    hint: 'Add a note…',
    review: 'Review',
    reviewing: 'Review note',
    cancel: 'Cancel',
    save: 'Save note',
    saved: 'Note saved',
    close: 'Close',
    privacy: 'Notes stay on this page until you reload.',
  },
  es: {
    heading: 'Nueva nota',
    title: 'Título',
    placeholder: 'Escribe un título',
    category: 'Categoría',
    options: ['Observación', 'Pregunta', 'Seguimiento'],
    notes: 'Notas',
    hint: 'Añade una nota…',
    review: 'Revisar',
    reviewing: 'Revisar nota',
    cancel: 'Cancelar',
    save: 'Guardar nota',
    saved: 'Nota guardada',
    close: 'Cerrar',
    privacy: 'Las notas se borran al recargar esta página.',
  },
};
const initial = { title: '', category: '0', notes: '' };

export function Playground({ lang }: { lang: keyof typeof labels }) {
  const t = labels[lang];
  const [draft, setDraft] = useState(initial);
  const [saved, setSaved] = useState<typeof draft>();
  const [open, setOpen] = useState(false);

  return (
    <>
      <form
        className="panel stack"
        onSubmit={(event) => {
          event.preventDefault();
          setOpen(true);
        }}
      >
        <h1>{t.heading}</h1>
        <Input
          label={t.title}
          name="title"
          placeholder={t.placeholder}
          required
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
        />
        <Select
          label={t.category}
          value={draft.category}
          options={t.options.map((label, i) => ({ label, value: String(i) }))}
          onValueChange={(category) => setDraft({ ...draft, category })}
        />
        <Textarea
          label={t.notes}
          placeholder={t.hint}
          name="notes"
          rows={4}
          value={draft.notes}
          onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
        />
        <Button
          type="submit"
          size="lg"
          rightIcon={
            <ArrowRight aria-hidden size={18} className="rtl:-scale-x-100" />
          }
        >
          {t.review}
        </Button>
        <p className="muted">{t.privacy}</p>
      </form>

      <Modal open={open} onOpenChange={setOpen} labels={{ close: t.close }}>
        <ModalHeader>
          <ModalTitle>{t.reviewing}</ModalTitle>
          <ModalClose />
        </ModalHeader>
        <ModalBody>
          <div className="stack">
            <p className="eyebrow">{t.options[Number(draft.category)]}</p>
            <h2>{draft.title}</h2>
            <p className="whitespace-pre-wrap">{draft.notes}</p>
          </div>
        </ModalBody>
        <ModalFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            {t.cancel}
          </Button>
          <Button
            onClick={() => {
              setSaved(draft);
              setDraft(initial);
              setOpen(false);
            }}
            leftIcon={<Check aria-hidden size={18} />}
          >
            {t.save}
          </Button>
        </ModalFooter>
      </Modal>
      <div role="status">
        {saved && (
          <article className="panel stack">
            <p className="eyebrow flex items-center gap-2">
              <FileText aria-hidden size={16} />
              {t.saved} · {t.options[Number(saved.category)]}
            </p>
            <h2>{saved.title}</h2>
            <p className="whitespace-pre-wrap">{saved.notes}</p>
          </article>
        )}
      </div>
    </>
  );
}
