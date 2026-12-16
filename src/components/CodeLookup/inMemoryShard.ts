/** Small in-memory indexes for Storybook and tests. Deployments use Codify's .mcdx files. */
import { normalize, type CodifyShard } from './engine';

export interface ShardDocument {
  fullid?: string;
  label: string;
  code: string;
  codetype: string;
  aliases?: string[];
  /** log-quantized usage prior 0-255 (default 0) */
  prior?: number;
}

export function makeShard(domain: string, docs: ShardDocument[]): CodifyShard {
  const enc = new TextEncoder();
  const codetypes = [...new Set(docs.map((d) => d.codetype))];

  // token → postings (docId<<1 | aliasBit), label tokens win over aliases
  const post = new Map<string, Map<number, number>>();
  const docTokens: string[][] = [];
  docs.forEach((doc, d) => {
    const labelToks = normalize(doc.label).split(' ').filter(Boolean);
    docTokens.push(labelToks);
    for (const t of labelToks) {
      if (!post.has(t)) post.set(t, new Map());
      post.get(t)!.set(d, 0);
    }
    for (const a of doc.aliases ?? []) {
      for (const t of normalize(a).split(' ').filter(Boolean)) {
        if (!post.has(t)) post.set(t, new Map());
        if (!post.get(t)!.has(d)) post.get(t)!.set(d, 1);
      }
    }
  });
  const tokens = [...post.keys()].sort();
  const tokenId = new Map(tokens.map((t, i) => [t, i]));

  const blob = (parts: string[]) => {
    const bytes = parts.map((p) => enc.encode(p));
    const offsets = new Uint32Array(parts.length + 1);
    let off = 0;
    bytes.forEach((b, i) => {
      offsets[i] = off;
      off += b.length;
    });
    offsets[parts.length] = off;
    const out = new Uint8Array(off);
    bytes.forEach((b, i) => out.set(b, offsets[i]));
    return { blob: out, offsets };
  };

  const postStart = new Uint32Array(tokens.length + 1);
  const flat: number[] = [];
  tokens.forEach((t, i) => {
    postStart[i] = flat.length;
    for (const [d, alias] of post.get(t)!) flat.push((d << 1) | alias);
  });
  postStart[tokens.length] = flat.length;
  const postings = new Uint32Array(flat);

  const docPrior = new Uint8Array(docs.map((d) => d.prior ?? 0));
  const tokenPrior = new Uint8Array(tokens.length);
  tokens.forEach((t, i) => {
    let m = 0;
    for (const [d] of post.get(t)!) m = Math.max(m, docPrior[d]);
    tokenPrior[i] = m;
  });
  const docFirstTok = new Uint32Array(
    docs.map((_, d) => tokenId.get(docTokens[d][0]) ?? 0xffffffff)
  );

  const tok = blob(tokens);
  const label = blob(docs.map((d) => d.label));
  const code = blob(docs.map((d) => d.code));
  const fullid = blob(docs.map((d, i) => d.fullid ?? `${d.codetype}:${i}`));

  return {
    domain,
    locale: 'en',
    docCount: docs.length,
    tokenCount: tokens.length,
    codetypes,
    tokenBlob: tok.blob,
    tokenOffsets: tok.offsets,
    postStart,
    postings,
    labelBlob: label.blob,
    labelOffsets: label.offsets,
    codeBlob: code.blob,
    codeOffsets: code.offsets,
    fullidBlob: fullid.blob,
    fullidOffsets: fullid.offsets,
    docCodetype: new Uint8Array(docs.map((d) => codetypes.indexOf(d.codetype))),
    docLen: new Uint8Array(docTokens.map((t) => Math.min(255, t.length))),
    docPrior,
    tokenPrior,
    docFirstTok,
    scoreBuf: new Float32Array(docs.length),
    maskBuf: new Uint8Array(docs.length),
    aliasBuf: new Uint8Array(docs.length),
    fuzzyBuf: new Uint8Array(docs.length),
    touched: new Uint32Array(docs.length),
  };
}
