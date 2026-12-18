import eslint from '@eslint/js';
import tseslint from '@typescript-eslint/eslint-plugin';
import tsparser from '@typescript-eslint/parser';
import jsxA11yPlugin from 'eslint-plugin-jsx-a11y';
import reactPlugin from 'eslint-plugin-react';
import reactHooksPlugin from 'eslint-plugin-react-hooks';

export default [
  eslint.configs.recommended,
  {
    files: [
      'src/**/*.{ts,tsx}',
      // DataVis NITRO stories live in the datavis submodule but are linted here.
      'packages/datavis/stories/**/*.{ts,tsx}',
    ],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: {
          jsx: true,
        },
      },
      globals: {
        React: 'readonly',
        document: 'readonly',
        window: 'readonly',
        localStorage: 'readonly',
        console: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        // DOM Elements
        HTMLElement: 'readonly',
        HTMLInputElement: 'readonly',
        HTMLButtonElement: 'readonly',
        HTMLDivElement: 'readonly',
        HTMLDListElement: 'readonly',
        HTMLSpanElement: 'readonly',
        HTMLParagraphElement: 'readonly',
        HTMLTableElement: 'readonly',
        HTMLTableSectionElement: 'readonly',
        HTMLTableRowElement: 'readonly',
        HTMLTableCellElement: 'readonly',
        HTMLTableCaptionElement: 'readonly',
        HTMLTextAreaElement: 'readonly',
        HTMLUListElement: 'readonly',
        HTMLLabelElement: 'readonly',
        HTMLHeadingElement: 'readonly',
        HTMLCanvasElement: 'readonly',
        HTMLImageElement: 'readonly',
        HTMLIFrameElement: 'readonly',
        HTMLStyleElement: 'readonly',
        HTMLVideoElement: 'readonly',
        HTMLFormElement: 'readonly',
        HTMLSelectElement: 'readonly',
        HTMLAnchorElement: 'readonly',
        SVGSVGElement: 'readonly',
        Node: 'readonly',
        Range: 'readonly',
        Text: 'readonly',
        // Events
        KeyboardEvent: 'readonly',
        MouseEvent: 'readonly',
        FocusEvent: 'readonly',
        Event: 'readonly',
        MediaQueryList: 'readonly',
        MediaQueryListEvent: 'readonly',
        NodeJS: 'readonly',
        // Build-time env (replaced by bundlers, e.g. process.env.NODE_ENV)
        process: 'readonly',
        // Browser APIs
        confirm: 'readonly',
        alert: 'readonly',
        ImageData: 'readonly',
        ResizeObserver: 'readonly',
        // Google Maps API (loaded externally)
        google: 'readonly',
        // Audio/Media APIs
        Blob: 'readonly',
        BlobPart: 'readonly',
        URL: 'readonly',
        navigator: 'readonly',
        MediaRecorder: 'readonly',
        MediaStream: 'readonly',
        MediaStreamConstraints: 'readonly',
        HTMLMediaElement: 'readonly',
        HTMLVideoElement: 'readonly',
        HTMLAudioElement: 'readonly',
        AudioContext: 'readonly',
        AudioBuffer: 'readonly',
        AnalyserNode: 'readonly',
        Uint8Array: 'readonly',
        Float32Array: 'readonly',
        ArrayBuffer: 'readonly',
        // Network / async / misc browser globals
        Window: 'readonly',
        fetch: 'readonly',
        AbortController: 'readonly',
        AbortSignal: 'readonly',
        TextDecoder: 'readonly',
        FormData: 'readonly',
        performance: 'readonly',
        requestIdleCallback: 'readonly',
        requestAnimationFrame: 'readonly',
        cancelAnimationFrame: 'readonly',
        queueMicrotask: 'readonly',
        ResizeObserver: 'readonly',
        getComputedStyle: 'readonly',
        // File APIs
        File: 'readonly',
        FileList: 'readonly',
        DataTransfer: 'readonly',
        // Encoding APIs
        atob: 'readonly',
        btoa: 'readonly',
        TextDecoder: 'readonly',
        TextEncoder: 'readonly',
        // Workers / fetch / binary
        Worker: 'readonly',
        fetch: 'readonly',
        Response: 'readonly',
        DecompressionStream: 'readonly',
        MessageEvent: 'readonly',
        self: 'readonly',
        performance: 'readonly',
        DataView: 'readonly',
        Uint32Array: 'readonly',
        Float32Array: 'readonly',
        Int32Array: 'readonly',
        // Observer APIs
        IntersectionObserver: 'readonly',
        IntersectionObserverEntry: 'readonly',
        MutationObserver: 'readonly',
        // IndexedDB
        indexedDB: 'readonly',
        IDBDatabase: 'readonly',
        IDBFactory: 'readonly',
        IDBKeyRange: 'readonly',
        IDBObjectStore: 'readonly',
        IDBTransactionMode: 'readonly',
        IDBOpenDBRequest: 'readonly',
        IDBRequest: 'readonly',
        // DOM types
        Element: 'readonly',
        Document: 'readonly',
        ScrollBehavior: 'readonly',
        // Types
        PermissionName: 'readonly',
      },
    },
    plugins: {
      '@typescript-eslint': tseslint,
      react: reactPlugin,
      'react-hooks': reactHooksPlugin,
      'jsx-a11y': jsxA11yPlugin,
    },
    rules: {
      ...tseslint.configs.recommended.rules,
      ...reactPlugin.configs.recommended.rules,
      ...reactHooksPlugin.configs.recommended.rules,
      ...jsxA11yPlugin.configs.recommended.rules,
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/no-explicit-any': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'react-hooks/exhaustive-deps': 'error',
      // The library is framework-agnostic: components receive data through props
      // and hand changes back through callbacks. Importing an app's data layer or
      // router here would pin every consumer to that stack.
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'meteor',
                'meteor/*',
                'next',
                'next/*',
                // Wildcards, not the two exact names: `react-router-dom` is one
                // of several router packages, and `react-router-dom/server` is
                // a subpath a bare-name pattern would let straight through.
                'react-router*',
                'react-router*/*',
              ],
              message:
                'Components must not depend on an app framework or router. Take data through props and navigate through an `onOpen` / `getHref` prop (module contract, CONTRIBUTING).',
            },
            {
              group: ['@tanstack/react-query', '@tanstack/query-*'],
              message:
                'Components must not fetch. Take `items` / `loading` / `error` as props and let the app own the query (module contract, CONTRIBUTING).',
            },
            {
              group: ['@fortawesome/*'],
              message: 'Icons come from `lucide-react`.',
            },
          ],
        },
      ],
    },
    settings: {
      react: {
        version: 'detect',
      },
    },
  },
  // Allow console logs in Storybook stories for development/testing
  {
    files: [
      'src/**/*.stories.{ts,tsx}',
      'packages/datavis/stories/**/*.stories.{ts,tsx}',
    ],
    rules: {
      'no-console': 'off',
    },
  },
  // The Hey Ozwell voice pipeline logs model-loading progress (which model, from where, how long) — it
  // streams ~1.3 GB of on-device models, so these are operational logs, not stray debugging. Mirrors the
  // stories override above.
  {
    files: [
      'src/components/AI/whisperTranscribe.ts',
      'src/components/AI/modelCache.ts',
      'src/components/AI/HeyOzwell/**/*.{ts,tsx,js}',
    ],
    rules: {
      'no-console': 'off',
    },
  },
  // Node CLI scripts (run outside the browser bundle)
  {
    files: ['scripts/**/*.mjs', 'agent/**/*.mjs'],
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
      },
    },
    rules: {
      'no-console': 'off',
    },
  },
  {
    ignores: ['dist/**', 'node_modules/**', '*.config.*', '.storybook/**'],
  },
];
