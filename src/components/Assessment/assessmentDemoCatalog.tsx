import {
  CodeLookup,
  type CodeLookupProps,
  type AssessmentCodingConfig,
} from '../CodeLookup';

// The public preview fetches WHO's source directly. A host serving Codify's
// versioned release uses the regular CodeLookup without this worker override.
const hostedIndex = import.meta.env.VITE_ASSESSMENT_WHO_INDEX_URL;
export const assessmentDemoCatalog: AssessmentCodingConfig = {
  whoIndexUrl: hostedIndex || '/codify/who/2019-covid-expanded',
};

function createPreviewWorker() {
  return new Worker(new URL('./assessmentDemo.worker.ts', import.meta.url), {
    type: 'module',
  });
}

export function AssessmentDemoLookup(props: CodeLookupProps) {
  return (
    <CodeLookup
      {...props}
      createWorker={
        !hostedIndex && props.codingPurpose === 'clinical'
          ? createPreviewWorker
          : undefined
      }
    />
  );
}
