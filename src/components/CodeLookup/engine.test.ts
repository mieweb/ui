import { makeShard, type ShardDocument as TestDoc } from './inMemoryShard';
import { describe, it, expect } from 'vitest';
import {
  normalize,
  familyTerm,
  familyKey,
  billableMask,
  resolveRememberedCodes,
  searchShards,
  type CodifyShard,
} from './engine';

/** Minimal shard stub with just the fields billableMask() reads. */
function shardWithCodes(entries: [codetype: string, code: string][]) {
  const codetypes = [...new Set(entries.map(([ct]) => ct))];
  const enc = new TextEncoder();
  const offsets = new Uint32Array(entries.length + 1);
  const parts: Uint8Array[] = [];
  let off = 0;
  for (let i = 0; i < entries.length; i++) {
    const bytes = enc.encode(entries[i][1]);
    parts.push(bytes);
    offsets[i] = off;
    off += bytes.length;
  }
  offsets[entries.length] = off;
  const blob = new Uint8Array(off);
  for (let i = 0; i < entries.length; i++) blob.set(parts[i], offsets[i]);
  return {
    docCount: entries.length,
    codetypes,
    docCodetype: new Uint8Array(entries.map(([ct]) => codetypes.indexOf(ct))),
    codeBlob: blob,
    codeOffsets: offsets,
  } as unknown as CodifyShard;
}

describe('billableMask', () => {
  it('marks leaf ICD-10 codes billable, roots and SNOMED not', () => {
    const s = shardWithCodes([
      ['ICD10', 'E11'], // root — has children
      ['ICD10', 'E11.621'], // leaf
      ['ICD10', 'E11.9'], // leaf
      ['ICD10', 'W21.31'], // has suffix children
      ['ICD10', 'W21.31xA'], // leaf
      ['SNOMED US', '73211009'], // not ICD-10
    ]);
    expect([...billableMask(s)]).toEqual([0, 1, 1, 0, 1, 0]);
  });
});

describe('normalize', () => {
  it('lowercases, strips accents and punctuation', () => {
    expect(normalize('Insuficiencia Cardíaca!')).toBe('insuficiencia cardiaca');
    expect(normalize('L-Dopres-Hydrochlorothiazide')).toBe(
      'l dopres hydrochlorothiazide'
    );
  });
});

describe('familyTerm', () => {
  it('meds group by the leading ingredient/brand word', () => {
    expect(familyTerm('med', 'levothyroxine sodium Oral Tablet')).toBe(
      'levothyroxine'
    );
  });
  it('short first words pull in the next word', () => {
    expect(familyTerm('med', 'L norgest/e.estradiol')).toBe('l norgest');
  });
  it('labs drop the LOINC property bracket', () => {
    expect(familyTerm('lab', 'Glucose [Mass/volume] in Serum or Plasma')).toBe(
      'glucose'
    );
  });
  it('other domains use two words', () => {
    expect(familyTerm('condition', 'Acute bronchitis due to virus')).toBe(
      'acute bronchitis'
    );
  });
});

describe('familyKey', () => {
  it('groups ICD-10 conditions by code root', () => {
    expect(
      familyKey('condition', 'Type 2 diabetes w/ foot ulcer', 'E11.621')
    ).toBe('condition:#E11');
    expect(familyKey('condition', 'Type 2 diabetes mellitus', 'E11')).toBe(
      'condition:#E11'
    );
  });
  it('groups SNOMED synonyms by concept id', () => {
    expect(familyKey('condition', 'Diabetes mellitus', '73211009')).toBe(
      familyKey('condition', 'DM - Diabetes mellitus', '73211009')
    );
  });
  it('keys programs and measures by their code, never merging', () => {
    expect(
      familyKey('occupational', 'Lead surveillance (general)', '1910.1025')
    ).toBe('occupational:#1910.1025');
    expect(
      familyKey('occupational', 'Lead surveillance (construction)', '1926.62')
    ).not.toBe(
      familyKey('occupational', 'Lead surveillance (general)', '1910.1025')
    );
    expect(familyKey('quality', 'Breast cancer screening', 'CMS125')).toBe(
      'quality:#CMS125'
    );
  });
  it('meds fall back to the family term', () => {
    expect(familyKey('med', 'losartan potassium 50 MG', '52175')).toBe(
      'med:losartan'
    );
  });
});

// =============================================================================
// searchShards — synthetic in-memory shard (mirrors the .mcdx layout that
// parseShard() produces, without the binary encoding)
// =============================================================================

describe('international condition catalog', () => {
  const who = makeShard('condition', [
    { codetype: 'ICD10WHO', code: 'J45.0', label: 'Allergic asthma' },
    { codetype: 'ICD10WHO', code: 'J45', label: 'Asthma' },
    { codetype: 'ICD10WHO', code: 'J45.9', label: 'Asthma, unspecified' },
  ]);
  who.catalogRelease = 'test-v2';
  const cm = makeShard('condition', [
    { codetype: 'ICD10', code: 'J45', label: 'Asthma' },
    { codetype: 'ICD10', code: 'J45.20', label: 'Intermittent asthma' },
    { codetype: 'SNOMED US', code: '123', label: 'Asthma' },
  ]);

  it('keeps separate WHO categories for both title and code hits while medications still collapse', () => {
    const meds = makeShard('med', [
      { codetype: 'RxNORM', code: '30', label: 'Asthma product 10 mg' },
      { codetype: 'RxNORM', code: '31', label: 'Asthma product 20 mg' },
    ]);
    const results = searchShards([who, meds], 'asthma', 10, true);
    expect(results.filter((r) => r.domain === 'med')).toHaveLength(1);
    expect(results.filter((r) => r.catalogRelease === 'test-v2')).toHaveLength(
      3
    );
    const codes = searchShards([who], 'J45', 10, true);
    expect(codes).toHaveLength(3);
    expect(codes[0].fullcode).toBe('J45');
    for (const query of ['j450', 'J45.0']) {
      expect(searchShards([who], query, 1, true)[0]).toMatchObject({
        fullcode: 'J45.0',
        catalogRelease: 'test-v2',
      });
    }
  });

  it('refreshes remembered labels and rejects retired, foreign and non-billable diagnoses', () => {
    const root = searchShards([who], 'J45')[0];
    const entries = [
      {
        ...root,
        label: 'Previously recorded label',
        catalogRelease: 'test-v1',
        score: 12,
      },
      { ...root, fullcode: 'J45.1', label: 'Retired' },
      ...searchShards([cm], 'asthma'),
    ];
    expect(
      resolveRememberedCodes(entries, new Map([['condition', who]]), false)
    ).toEqual([
      expect.objectContaining({
        label: 'Asthma',
        catalogRelease: 'test-v2',
        score: 12,
        viaMemory: true,
      }),
    ]);
    expect(
      resolveRememberedCodes(entries, new Map([['condition', cm]]), true)
    ).toEqual([
      expect.objectContaining({ fullcode: 'J45.20', codetype: 'ICD10' }),
    ]);
    expect(resolveRememberedCodes(entries, new Map(), false)).toEqual([]);
  });
});

describe('searchShards', () => {
  const conditions = makeShard('condition', [
    { label: 'Congestive heart failure', code: 'I50.9', codetype: 'ICD10' },
    { label: 'Heart transplant status', code: 'Z94.1', codetype: 'ICD10' },
    { label: 'Congenital heart disease', code: 'Q24.9', codetype: 'ICD10' },
  ]);

  it('every token is a word prefix, AND semantics', () => {
    const r = searchShards([conditions], 'con hea fa');
    expect(r).toHaveLength(1);
    expect(r[0].label).toBe('Congestive heart failure');
    expect(r[0].viaAlias).toBe(false);
  });

  it('returns nothing when a token matches nothing', () => {
    expect(searchShards([conditions], 'con hea zz')).toHaveLength(0);
  });

  it('resets scratch buffers after an aborted (no-match) query', () => {
    // regression: an aborted multi-token query used to leave partial token
    // masks in the shard's scratch buffers, corrupting the next search
    searchShards([conditions], 'con hea zz');
    const r = searchShards([conditions], 'con hea fa');
    expect(r).toHaveLength(1);
    expect(r[0].label).toBe('Congestive heart failure');
  });

  it('flags alias matches with viaAlias', () => {
    const meds = makeShard('med', [
      {
        label: 'furosemide 40 MG Oral Tablet',
        code: '310429',
        codetype: 'RxNORM',
        aliases: ['lasix'],
      },
      { label: 'metoprolol tartrate', code: '866514', codetype: 'RxNORM' },
    ]);
    const r = searchShards([meds], 'lasix');
    expect(r).toHaveLength(1);
    expect(r[0].label).toMatch(/furosemide/);
    expect(r[0].viaAlias).toBe(true);
  });

  it('falls back to edit-distance-1 typos and flags viaFuzzy', () => {
    const r = searchShards([conditions], 'congestve');
    expect(r.length).toBeGreaterThan(0);
    expect(r[0].label).toBe('Congestive heart failure');
    expect(r[0].viaFuzzy).toBe(true);
  });

  it('ranks frequently-used docs above rare ones with equal text relevance', () => {
    const meds = makeShard('med', [
      { label: 'metoprolol tartrate', code: '866514', codetype: 'RxNORM' },
      {
        label: 'metformin hydrochloride',
        code: '861007',
        codetype: 'RxNORM',
        prior: 220,
      },
    ]);
    const r = searchShards([meds], 'met');
    expect(r[0].label).toMatch(/metformin/);
  });

  it('collapses family variants to one row, keeping the shortest label', () => {
    const meds = makeShard('med', [
      {
        label: 'lisinopril 10 MG Oral Tablet',
        code: '314076',
        codetype: 'RxNORM',
      },
      {
        label: 'lisinopril 20 MG Oral Tablet [Zestril]',
        code: '104377',
        codetype: 'RxNORM',
      },
      { label: 'losartan potassium 50 MG', code: '979485', codetype: 'RxNORM' },
    ]);
    const collapsed = searchShards([meds], 'lisinopril', 20, true);
    expect(collapsed).toHaveLength(1);
    expect(collapsed[0].label).toBe('lisinopril 10 MG Oral Tablet');
    const flat = searchShards([meds], 'lisinopril', 20, false);
    expect(flat).toHaveLength(2);
  });

  it('expands ambiguous prefixes toward high-usage docs (> MAX_EXPANSIONS tokens)', () => {
    // 200 single-token docs sharing the prefix "z" — more than the expansion
    // cap — where only one is popular; the prior-driven selection must reach it
    const docs: TestDoc[] = Array.from({ length: 200 }, (_, i) => ({
      label: `z${String(i).padStart(3, '0')}drug`,
      code: String(i),
      codetype: 'RxNORM',
      prior: i === 150 ? 255 : 0,
    }));
    const r = searchShards([makeShard('med', docs)], 'z');
    expect(r.length).toBeGreaterThan(0);
    expect(r[0].label).toBe('z150drug');
  });

  describe('code search', () => {
    it('finds an entry by its exact code, punctuation-insensitive', () => {
      const r = searchShards([conditions], 'I50.9');
      expect(r.length).toBeGreaterThan(0);
      expect(r[0].label).toBe('Congestive heart failure');
      expect(r[0].viaCode).toBe(true);
      // dot optional
      expect(searchShards([conditions], 'i509')[0].label).toBe(
        'Congestive heart failure'
      );
    });

    it('matches by code prefix, exact code ranking first', () => {
      const shard = makeShard('condition', [
        { label: 'Type 2 diabetes mellitus', code: 'E11', codetype: 'ICD10' },
        {
          label: 'Type 2 diabetes w/ foot ulcer',
          code: 'E11.621',
          codetype: 'ICD10',
        },
      ]);
      const r = searchShards([shard], 'e11');
      expect(r).toHaveLength(2);
      expect(r[0].fullcode).toBe('E11');
      expect(r[1].fullcode).toBe('E11.621');
    });

    it('code matches outrank label matches for a code-shaped query', () => {
      const shard = makeShard('condition', [
        { label: 'Z94 syndrome variant', code: 'Q99.9', codetype: 'ICD10' },
        { label: 'Heart transplant status', code: 'Z94.1', codetype: 'ICD10' },
      ]);
      const r = searchShards([shard], 'z94');
      expect(r[0].fullcode).toBe('Z94.1');
      expect(r[0].viaCode).toBe(true);
    });

    it('does not code-search queries without digits or with spaces', () => {
      // "zzz" is no code prefix and no label token — nothing comes back
      expect(searchShards([conditions], 'zzz')).toHaveLength(0);
      // multi-word queries keep pure label semantics
      const r = searchShards([conditions], 'heart failure');
      expect(r).toHaveLength(1);
      expect(r[0].viaCode).toBeFalsy();
    });

    it('dedupes a doc matched by both label and code', () => {
      const shard = makeShard('condition', [
        { label: 'B12 deficiency anemia', code: 'D51.9', codetype: 'ICD10' },
      ]);
      const r = searchShards([shard], 'b12');
      expect(r).toHaveLength(1);
    });

    it('collapse keeps one row per family across label and code hits', () => {
      const shard = makeShard('condition', [
        { label: 'Type 2 diabetes mellitus', code: 'E11', codetype: 'ICD10' },
        {
          label: 'Type 2 diabetes w/ foot ulcer',
          code: 'E11.621',
          codetype: 'ICD10',
        },
        { label: 'E11 review encounter', code: 'Z09.1', codetype: 'ICD10' },
      ]);
      const r = searchShards([shard], 'e11', 20, true);
      // one row for the #E11 code family (exact code represents), one for
      // the label-matched Z09 family
      expect(r).toHaveLength(2);
      expect(r[0].fullcode).toBe('E11');
      expect(r[0].viaCode).toBe(true);
    });

    it('applies boostCodetypes to code matches', () => {
      const shard = makeShard('condition', [
        { label: 'Other disorder', code: 'E11.8', codetype: 'SNOMED US' },
        { label: 'Type 2 diabetes, unspec', code: 'E11.9', codetype: 'ICD10' },
      ]);
      const r = searchShards([shard], 'e11', 20, false, {
        boostCodetypes: ['ICD10'],
      });
      // equal key lengths — the boosted ICD-10 code must rank first
      expect(r[0].fullcode).toBe('E11.9');
    });

    it('restricts label and code matches to opts.codetypes', () => {
      const shard = makeShard('condition', [
        { label: 'Heart failure', code: 'I50.9', codetype: 'ICD10' },
        {
          label: 'Heart failure (disorder)',
          code: '84114007',
          codetype: 'SNOMED US',
        },
      ]);
      // label search
      const labels = searchShards([shard], 'heart failure', 20, false, {
        codetypes: ['ICD10'],
      });
      expect(labels).toHaveLength(1);
      expect(labels[0].codetype).toBe('ICD10');
      // code search
      expect(
        searchShards([shard], '8411', 20, false, { codetypes: ['ICD10'] })
      ).toHaveLength(0);
      // a shard with none of the requested systems yields nothing
      expect(
        searchShards([shard], 'heart failure', 20, false, {
          codetypes: ['ICD11'],
        })
      ).toHaveLength(0);
      // an empty codetypes array means "no filter", same as omitting it
      expect(
        searchShards([shard], 'heart failure', 20, false, { codetypes: [] })
      ).toHaveLength(2);
    });

    it('still finds the exact code among many prefix matches (scan cap)', () => {
      // 1500 codes share the prefix — beyond MAX_CODE_SCAN — but the exact
      // match sits at the start of the sorted range and is always scanned
      const docs: TestDoc[] = Array.from({ length: 1500 }, (_, i) => ({
        label: `filler ${i}`,
        code: `90.${String(i).padStart(4, '0')}`,
        codetype: 'ICD10',
      }));
      docs.push({ label: 'Exact hit', code: '90', codetype: 'ICD10' });
      const r = searchShards([makeShard('condition', docs)], '90');
      expect(r[0].label).toBe('Exact hit');
    });
  });
});
