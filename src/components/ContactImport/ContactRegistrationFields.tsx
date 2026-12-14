import * as rendererRuntime from '@esheet/renderer';
import {
  createContext,
  Fragment,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';
import type {
  FieldComponentProps,
  FieldDefinition,
  FormDefinition,
  FormResponse,
  SectionFieldDefinition,
} from '@esheet/core';
import {
  EsheetRenderer,
  FieldNode,
  type EsheetRendererHandle,
} from '@esheet/renderer';
import {
  contactRegistrationFormSections,
  type ContactRegistrationFormPart,
} from './contactRegistrationForm';

export { formDefinitionSchema } from '@esheet/core';

/** Earlier renderer releases cannot bind native questions to contact controls. */
export const registrationRendererAvailable =
  'FieldComponentsContext' in rendererRuntime;

export type RenderContactQuestion = (
  field: FieldDefinition | undefined,
  answer: string | undefined,
  control: ReactElement
) => ReactElement;

interface PresentedSection {
  content: ReactNode;
  /** Additional vCard rows entered outside the individually authored questions. */
  answer?: string;
}

interface RegistrationFieldsProps {
  definition: FormDefinition;
  responseRef: RefObject<(() => FormResponse) | undefined>;
  renderSection: (
    part: ContactRegistrationFormPart,
    section: SectionFieldDefinition,
    renderQuestion: RenderContactQuestion
  ) => PresentedSection;
}

const SectionContext = createContext<
  | {
      sections: ReturnType<typeof contactRegistrationFormSections>;
      render: RegistrationFieldsProps['renderSection'];
      answered: Set<string>;
    }
  | undefined
>(undefined);
const QuestionContext = createContext<
  { content: ReactElement; answer?: string } | undefined
>(undefined);

function useContactAnswer(
  { field, form }: FieldComponentProps,
  value?: string
) {
  const answered = useContext(SectionContext)?.answered;
  const id = field.definition.id;
  useLayoutEffect(() => {
    if (!answered) return;
    const state = form.getState();
    const current = state.getResponse(id);
    if (value !== undefined && value !== '') {
      answered.add(id);
      if (current?.answer !== value) state.setResponse(id, { answer: value });
    } else {
      answered.delete(id);
      if (current) state.clearResponse(id);
    }
  }, [form, id, answered, value]);
  useLayoutEffect(
    () => () => {
      answered?.delete(id);
      if (form.getState().getResponse(id)) form.getState().clearResponse(id);
    },
    [form, id, answered]
  );
}

function ContactQuestion(props: FieldComponentProps) {
  const bound = useContext(QuestionContext);
  useContactAnswer(props, bound?.answer);
  return bound?.content ?? null;
}

function ContactSection(props: FieldComponentProps) {
  const context = useContext(SectionContext)!;
  const { part, section } = context.sections.find(
    ({ section }) => section.id === props.field.definition.id
  )!;
  const renderQuestion: RenderContactQuestion = (question, answer, content) => {
    if (!question) return content;
    return (
      <QuestionContext.Provider key={question.id} value={{ content, answer }}>
        <FieldNode id={question.id} form={props.form} ui={props.ui} />
      </QuestionContext.Provider>
    );
  };
  const presented = context.render(part, section, renderQuestion);
  useContactAnswer(props, presented.answer);
  return <Fragment>{presented.content}</Fragment>;
}

/** The definition and the native response IDs are identical in the builder and registration editor. */
export default function ContactRegistrationFields({
  definition,
  renderSection,
  responseRef,
}: RegistrationFieldsProps) {
  const renderer = useRef<EsheetRendererHandle>(null);
  const answered = useRef(new Set<string>()).current;
  const sections = useMemo(
    () => contactRegistrationFormSections(definition),
    [definition]
  );
  const components = useMemo(() => {
    const map: Record<string, typeof ContactQuestion | typeof ContactSection> =
      Object.create(null);
    function bindQuestion(field: FieldDefinition) {
      map[field.id] = ContactQuestion;
      if (field.fieldType === 'section') field.fields?.forEach(bindQuestion);
    }
    for (const { section } of sections) {
      map[section.id] = ContactSection;
      section.fields?.forEach(bindQuestion);
    }
    return map;
  }, [sections]);
  useLayoutEffect(() => {
    responseRef.current = () =>
      Object.fromEntries(
        Object.entries(renderer.current?.getRawResponse() ?? {}).filter(
          ([id]) => answered.has(id)
        )
      );
    return () => {
      responseRef.current = undefined;
    };
  }, [answered, responseRef]);
  return (
    <SectionContext.Provider
      value={{ sections, render: renderSection, answered }}
    >
      <EsheetRenderer
        ref={renderer}
        formDataInput={definition}
        fieldComponents={components}
        className="contact-import__esheet"
        strict
        topNavigation={false}
        bottomNavigation={false}
      />
    </SectionContext.Provider>
  );
}
