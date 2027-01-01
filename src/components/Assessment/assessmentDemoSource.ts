import { unzipSync, strFromU8 } from 'fflate';
import { SaxesParser } from 'saxes';
import { normalize } from '../CodeLookup/engine';
import { makeShard, type ShardDocument } from '../CodeLookup/inMemoryShard';

// Only used by the public Storybook examples. Confirm the row and token
// parity test against Codify when changing this release or its aliases.
export const archiveHash =
  '344c571aa9aed3b9ad1c80261b7828c45cfb5fc0b1a5da64aecef354dff5b3d9';
export const previewRelease = '2019-covid-expanded';

const phrases = [
  ['congestive heart failure', 'chf', 'lvhf'],
  ['left ventricular failure', 'lvhf'],
  ['hypertension', 'htn'],
  ['atrial fibrillation', 'afib'],
  ['coronary artery bypass', 'cabg'],
  ['chronic obstructive pulmonary disease', 'copd'],
  ['urinary tract infection', 'uti'],
  ['chronic kidney disease', 'ckd'],
  ['pulmonary embolism', 'pe'],
  ['myocardial infarction', 'mi'],
  ['rheumatoid arthritis', 'ra'],
  ['warfarin', 'coumadin'],
  ['influenza', 'flu'],
];

export function buildPreviewCatalog(data: Uint8Array) {
  const archive = unzipSync(data, {
    filter: (file) => file.name === 'icd102019en.xml',
  });
  const docs: ShardDocument[] = [];
  const parser = new SaxesParser();
  let code: string | undefined;
  let kind: string | undefined;
  let label: string | undefined;
  let preferred = '';
  let long = '';
  let reference = false;
  parser.on('opentag', ({ name, attributes }) => {
    if (name === 'Class' && attributes.kind === 'category')
      code = attributes.code;
    if (!code) return;
    if (name === 'Rubric') kind = attributes.kind;
    if (name === 'Label' && (kind === 'preferred' || kind === 'preferredLong'))
      label = '';
    if (name === 'Reference') reference = true;
  });
  parser.on('text', (text) => {
    if (label !== undefined && !reference) label += text;
  });
  parser.on('closetag', ({ name }) => {
    if (!code) return;
    if (name === 'Reference') reference = false;
    if (name === 'Label' && label !== undefined) {
      if (kind === 'preferredLong') long = label.trim();
      else preferred = label.trim();
      label = undefined;
    }
    if (name === 'Rubric') kind = undefined;
    if (name === 'Class') {
      const title = long || preferred;
      const words = ' ' + normalize(title) + ' ';
      docs.push({
        code,
        label: title,
        aliases: phrases.flatMap(([term, ...aliases]) =>
          words.includes(' ' + term + ' ') ? aliases : []
        ),
        codetype: 'ICD10WHO',
        fullid: 'ICD10WHO|' + code,
      });
      code = undefined;
      preferred = long = '';
    }
  });
  parser.write(strFromU8(archive['icd102019en.xml'])).close();
  if (docs.length !== 11243 || docs.some((doc) => !doc.label))
    throw new Error('Invalid category list');
  docs.sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
  return {
    ...makeShard('condition', docs),
    catalogRelease: previewRelease,
  };
}
