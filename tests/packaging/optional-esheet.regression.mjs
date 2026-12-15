import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import ts from 'typescript';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

test('default declarations work without eSheet and retain native registration types', () => {
  // Unlike application tests, declaration builds need the native peer artifacts.
  execFileSync(process.execPath, [join(root, 'scripts/build-esheet.mjs')], {
    cwd: root,
    stdio: 'inherit',
  });
  const scratch = mkdtempSync(join(root, '.packaging-esheet-'));
  try {
    const outDir = join(scratch, 'dist');
    const build = (entries) => {
      try {
        execFileSync(
          process.execPath,
          [
            '--max-old-space-size=8192',
            join(root, 'node_modules/tsup/dist/cli-default.js'),
            '--silent',
            '--out-dir',
            outDir,
          ],
          {
            cwd: root,
            env: { ...process.env, MIEWEB_DTS_ENTRIES: entries },
            stdio: 'pipe',
          }
        );
      } catch (error) {
        throw new Error(
          `Declaration build failed for ${entries}:\n${error.stdout ?? ''}\n${error.stderr ?? ''}`,
          { cause: error }
        );
      }
    };
    build('components/ContactImport/index');
    build('index');
    build(
      'components/ContactImport/index,components/EntitySearch/index,esheet'
    );

    for (const extension of ['d.ts', 'd.cts']) {
      const entries = [
        'index',
        'components/ContactImport/index',
        'components/EntitySearch/index',
      ];
      const seen = new Set();
      const inspect = (file) => {
        if (seen.has(file)) return;
        seen.add(file);
        const text = readFileSync(file, 'utf8');
        assert.doesNotMatch(text, /['"]@esheet\//);
        assert.doesNotMatch(text, /mieweb-ui-dts-|packages\/esheet/);
        const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
        const visit = (node) => {
          if (ts.isStringLiteral(node) && node.text.startsWith('.')) {
            const resolved = ts.resolveModuleName(
              node.text,
              file,
              {
                moduleResolution: ts.ModuleResolutionKind.NodeNext,
              },
              ts.sys
            ).resolvedModule;
            assert.ok(
              resolved,
              `Unresolved declaration import ${node.text} in ${file}`
            );
            inspect(resolved.resolvedFileName);
          }
          ts.forEachChild(node, visit);
        };
        visit(source);
      };
      entries.forEach((entry) =>
        inspect(join(outDir, `${entry}.${extension}`))
      );
      assert.match(
        readFileSync(join(outDir, `esheet.${extension}`), 'utf8'),
        /from ['"]@esheet\/core['"]/
      );

      const consumer = join(
        scratch,
        extension === 'd.ts' ? 'consumer.mts' : 'consumer.cts'
      );
      writeFileSync(
        consumer,
        `
import type { ContactImportDialogProps as RootProps, ContactRegistrationTemplate } from './dist/index.${extension}';
import type { ContactImportDialogProps } from './dist/components/ContactImport/index.${extension}';
import type { EntitySearchProps } from './dist/components/EntitySearch/index.${extension}';
type Assert<T extends true> = T;
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Template = Assert<Equal<NonNullable<ContactImportDialogProps['registrationTemplate']>, ContactRegistrationTemplate>>;
type Root = Assert<Equal<RootProps, ContactImportDialogProps>>;
type Answers = NonNullable<Parameters<ContactImportDialogProps['onSave']>[2]>;
declare const props: ContactImportDialogProps;
declare const picker: EntitySearchProps;
declare const template: ContactRegistrationTemplate;
declare const answers: Answers;
template.pages[0].fields?.[0].fieldType;
answers['authored-question'].answer;
// @ts-expect-error native required FormDefinition fields must not be erased
const invalid: ContactRegistrationTemplate = {};
`
      );
      const options = {
        strict: true,
        skipLibCheck: false,
        noEmit: true,
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.NodeNext,
        moduleResolution: ts.ModuleResolutionKind.NodeNext,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
        types: [],
      };
      const host = ts.createCompilerHost(options);
      const fileExists = host.fileExists.bind(host);
      host.fileExists = (file) =>
        !/[/\\]@esheet[/\\]|[/\\]packages[/\\]esheet[/\\]/.test(file) &&
        fileExists(file);
      const program = ts.createProgram([consumer], options, host);
      const diagnostics = ts.getPreEmitDiagnostics(program);
      assert.equal(
        diagnostics.length,
        0,
        ts.formatDiagnosticsWithColorAndContext(diagnostics, {
          getCurrentDirectory: () => root,
          getCanonicalFileName: (file) => file,
          getNewLine: () => '\n',
        })
      );

      writeFileSync(
        consumer,
        `
import type { FormDefinition, FormResponse } from '@esheet/core';
import type { ContactImportDialogProps } from './dist/components/ContactImport/index.${extension}';
type Assert<T extends true> = T;
type Template = NonNullable<ContactImportDialogProps['registrationTemplate']>;
type Answers = NonNullable<Parameters<ContactImportDialogProps['onSave']>[2]>;
type NativeTemplate = Assert<FormDefinition extends Template ? true : false>;
type FullTemplate = Assert<Template extends FormDefinition ? true : false>;
type NativeAnswers = Assert<FormResponse extends Answers ? true : false>;
type FullAnswers = Assert<Answers extends FormResponse ? true : false>;
`
      );
      const native = ts.createProgram([consumer], options);
      const nativeDiagnostics = ts.getPreEmitDiagnostics(native);
      assert.equal(
        nativeDiagnostics.length,
        0,
        ts.formatDiagnosticsWithColorAndContext(nativeDiagnostics, {
          getCurrentDirectory: () => root,
          getCanonicalFileName: (file) => file,
          getNewLine: () => '\n',
        })
      );
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
