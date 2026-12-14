/**
 * Builds the .d.ts / .d.cts declarations in sequential batches (#496).
 *
 * tsup bundles declarations for every entry in a single rollup-plugin-dts
 * pass, and with ~85 entries that pass no longer fits in an 8 GB heap, even
 * though any single entry is cheap (`index`, which re-exports nearly
 * everything, needs ~1 GB). tsup runs the configs of an array config
 * concurrently, so batching has to happen here: one tsup process per batch,
 * one after another, so each batch's memory is released before the next.
 *
 * Batches:
 * - `datavis` alone, the only entry using `dts.resolve` for dependencies.
 * - `index` alone — the largest declaration graph.
 * - Everything else in chunks of MIEWEB_DTS_BATCH_SIZE (default 20).
 *
 * Expects the JS build (plain `tsup`) to have run first; it owns `clean`.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { entries } from '../tsup.entries.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Inline native core declarations in the default graph, not the optional peer.
 * tsup externalizes peers before its declaration resolver runs, and noExternal
 * only applies to JS. Emit declarations first so Rollup sees a local file ID
 * instead of the peer name. No public type is substituted or narrowed.
 */
export function prepareDeclarationEntries(batch) {
  const portable = [
    'index',
    'components/ContactImport/index',
    'components/EntitySearch/index',
  ];
  if (!Object.keys(batch).some((name) => portable.includes(name))) return batch;

  const staging = mkdtempSync(join(root, '.mieweb-ui-dts-'));
  process.once('exit', () => rmSync(staging, { recursive: true, force: true }));
  const config = ts.readConfigFile(
    join(root, 'tsconfig.build.json'),
    ts.sys.readFile
  );
  if (config.error)
    throw new Error(
      ts.flattenDiagnosticMessageText(config.error.messageText, '\n')
    );
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
  if (parsed.errors.length) {
    throw new Error(
      parsed.errors
        .map((error) =>
          ts.flattenDiagnosticMessageText(error.messageText, '\n')
        )
        .join('\n')
    );
  }
  const program = ts.createProgram(
    Object.entries(batch)
      .filter(([name]) => portable.includes(name))
      .map(([, file]) => resolve(root, file)),
    {
      ...parsed.options,
      noEmit: false,
      declaration: true,
      emitDeclarationOnly: true,
      declarationMap: false,
      rootDir: join(root, 'src'),
      outDir: staging,
    }
  );
  const core = join(root, 'packages/esheet/packages/core/dist/index.d.ts');
  const result = program.emit(undefined, undefined, undefined, true, {
    afterDeclarations: [
      (context) => {
        let sourceFile;
        const visit = (node) => {
          if (ts.isStringLiteral(node) && node.text === '@esheet/core') {
            return context.factory.createStringLiteral(core);
          }
          if (
            ts.isStringLiteral(node) &&
            node.text.startsWith('.') &&
            node.text.endsWith('.css')
          ) {
            return context.factory.createStringLiteral(
              resolve(dirname(sourceFile.fileName), node.text)
            );
          }
          return ts.visitEachChild(node, visit, context);
        };
        return (source) => {
          sourceFile = source;
          return ts.visitNode(source, visit);
        };
      },
    ],
  });
  if (
    result.emitSkipped ||
    result.diagnostics.some((d) => d.category === ts.DiagnosticCategory.Error)
  ) {
    throw new Error(
      ts.formatDiagnosticsWithColorAndContext(result.diagnostics, {
        getCurrentDirectory: () => root,
        getCanonicalFileName: (file) => file,
        getNewLine: () => '\n',
      })
    );
  }
  return Object.fromEntries(
    Object.entries(batch).map(([name, file]) => [
      name,
      portable.includes(name)
        ? join(
            staging,
            relative(join(root, 'src'), resolve(root, file)).replace(
              /\.tsx?$/,
              '.d.ts'
            )
          )
        : file,
    ])
  );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const tsupCli = join(root, 'node_modules', 'tsup', 'dist', 'cli-default.js');
  const DEFAULT_BATCH_SIZE = 20;
  const rawBatchSize = process.env.MIEWEB_DTS_BATCH_SIZE;
  const batchSize =
    rawBatchSize === undefined || rawBatchSize === ''
      ? DEFAULT_BATCH_SIZE
      : Number(rawBatchSize);
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    console.error(
      `MIEWEB_DTS_BATCH_SIZE must be a positive integer (got "${rawBatchSize}").`
    );
    process.exit(1);
  }

  const SOLO = ['datavis', 'index'];
  const rest = Object.keys(entries).filter((name) => !SOLO.includes(name));

  const batches = SOLO.map((name) => [name]);
  for (let start = 0; start < rest.length; start += batchSize) {
    batches.push(rest.slice(start, start + batchSize));
  }

  const started = Date.now();
  batches.forEach((batch, index) => {
    const label = `[dts ${index + 1}/${batches.length}] ${batch.length} entr${batch.length === 1 ? 'y' : 'ies'}`;
    console.log(`${label}: ${batch.join(', ')}`);
    const batchStarted = Date.now();
    execFileSync(
      process.execPath,
      ['--max-old-space-size=8192', tsupCli, '--silent'],
      {
        cwd: root,
        stdio: 'inherit',
        env: { ...process.env, MIEWEB_DTS_ENTRIES: batch.join(',') },
      }
    );
    console.log(
      `${label} done in ${((Date.now() - batchStarted) / 1000).toFixed(1)}s`
    );
  });
  console.log(
    `[dts] ${batches.length} batches in ${((Date.now() - started) / 1000).toFixed(1)}s`
  );
}
