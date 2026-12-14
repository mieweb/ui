import { useId, type ReactNode } from 'react';
import { ChevronDown, type LucideIcon } from 'lucide-react';

export interface ContactSectionDisclosure {
  expanded: boolean;
  onToggle(): void;
}

/** Keep the section toggle and Add action independently keyboard-accessible. */
export function ContactEditorSection({
  id,
  title,
  Icon,
  add,
  disclosure,
  problem,
  children,
}: {
  id: string;
  title: string;
  Icon: LucideIcon;
  add?: ReactNode;
  disclosure?: ContactSectionDisclosure;
  problem?: string;
  children: ReactNode;
}) {
  const contentId = useId();
  const expanded = disclosure?.expanded ?? true;
  const heading = (
    <>
      <Icon size={17} aria-hidden="true" />
      {title}
    </>
  );
  return (
    <section className="contact-import__method" aria-label={title}>
      <div className="contact-import__method-heading">
        <h3 id={id} tabIndex={-1}>
          {disclosure ? (
            <button
              type="button"
              className="contact-import__section-toggle"
              aria-expanded={expanded}
              aria-controls={contentId}
              onClick={disclosure.onToggle}
            >
              {heading}
              <ChevronDown size={15} aria-hidden="true" />
            </button>
          ) : (
            heading
          )}
        </h3>
        {expanded && add}
      </div>
      <div id={contentId} hidden={!expanded}>
        {problem && (
          <p className="contact-import__entry-error" role="alert">
            {problem}
          </p>
        )}
        {children}
      </div>
    </section>
  );
}
