import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, execSync } from 'node:child_process';

import type { StorybookConfig } from '@storybook/react-vite';
import { loadEnv, type Plugin } from 'vite';
import remarkGfm from 'remark-gfm';

const storybookDir = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(storybookDir, '..');
// Use the same scanner assets here as a host serving the published package.
execFileSync(process.execPath, [
  path.join(workspaceRoot, 'scripts/copy-contact-ocr.mjs'),
  path.join(storybookDir, 'public/contact-ocr'),
]);
const monorepoRoot = path.resolve(workspaceRoot, '../..');
const rootNodeModulesDir = path.join(workspaceRoot, 'node_modules');
// pnpm exposes transitive (non-hoisted) dependencies under
// `<root>/node_modules/.pnpm/node_modules`. Resolve this against whichever layout
// actually exists: the standalone repo's own store first, then a monorepo root.
const pnpmVirtualNodeModulesCandidates = [
  path.join(rootNodeModulesDir, '.pnpm/node_modules'),
  path.join(monorepoRoot, 'node_modules/.pnpm/node_modules'),
];
const pnpmVirtualNodeModulesDir =
  pnpmVirtualNodeModulesCandidates.find((candidate) => existsSync(candidate)) ??
  pnpmVirtualNodeModulesCandidates[0];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function readDependencyNames(packageDirName: string): string[] {
  const packageJsonPath = path.join(rootNodeModulesDir, packageDirName, 'package.json');

  if (!existsSync(packageJsonPath)) {
    return [];
  }

  try {
    const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as {
      dependencies?: Record<string, string>;
    };

    return Object.keys(packageJson.dependencies ?? {});
  } catch {
    return [];
  }
}

const datavisDependencyNames = Array.from(
  new Set(readDependencyNames('@mieweb/datavis')),
);

const esheetPackagesDir = path.join(workspaceRoot, 'packages/esheet/packages');
const esheetSourceAliases = ['core', 'fields', 'adapters', 'builder', 'renderer'].map(
  (pkg) => ({
    find: new RegExp(`^@esheet/${pkg}$`),
    replacement: path.join(esheetPackagesDir, pkg, 'src/index.ts'),
  }),
);

esheetSourceAliases.push({
  find: /^@esheet\/styles$/,
  replacement: path.join(esheetPackagesDir, 'styles/src/index.output.css'),
});

const localUiAliases = [
  {
    find: /^@mieweb\/ui\/components\/(.+)$/,
    replacement: `${path.join(workspaceRoot, 'src/components')}/$1`,
  },
  {
    find: /^@mieweb\/ui\/styles\.css$/,
    replacement: path.join(workspaceRoot, 'src/styles/base.css'),
  },
  // DataVis stories use the same hook exports as package consumers. Pages
  // builds the catalog from source before any library dist files exist.
  {
    find: /^@mieweb\/ui\/hooks$/,
    replacement: path.join(workspaceRoot, 'src/hooks/index.ts'),
  },
  {
    find: /^@mieweb\/ui\/utils$/,
    replacement: path.join(workspaceRoot, 'src/utils/index.ts'),
  },
  {
    find: /^@mieweb\/ui$/,
    replacement: path.join(workspaceRoot, 'src/index.ts'),
  },
] as const;

const datavisCjsInteropDependencies = [
  'underscore',
  'sprintf-js',
  'bignumber.js',
  'numeral',
  'moment',
  'json-formatter-js',
  'papaparse',
] as const;

const datavisLegacySubpathDependencies = [
  'core-js/es/string/replace-all',
] as const;

// CJS-only transitive dependencies (via react-i18next → html-parse-stringify →
// void-elements) that live only in the pnpm virtual store. They must be aliased
// to a resolvable path and force-included so Vite pre-bundles them with proper
// CJS→ESM default-export interop; otherwise `void-elements` is served raw and
// throws "does not provide an export named 'default'".
//
// The shared `pnpmVirtualNodeModulesDir` is computed from `monorepoRoot`, which
// does not match this repo's layout; resolve against the workspace-local pnpm
// store instead.
const workspacePnpmVirtualNodeModulesDir = path.join(
  rootNodeModulesDir,
  '.pnpm/node_modules',
);

const pnpmVirtualCjsInteropDependencies = [
  'react-i18next',
  'html-parse-stringify',
  'void-elements',
] as const;

const pnpmVirtualCjsInteropAliases = pnpmVirtualCjsInteropDependencies
  .filter(
    (dependencyName) =>
      !existsSync(path.join(rootNodeModulesDir, dependencyName)) &&
      existsSync(path.join(workspacePnpmVirtualNodeModulesDir, dependencyName)),
  )
  .map((dependencyName) => ({
    find: new RegExp(`^${escapeRegExp(dependencyName)}(\/.*)?$`),
    replacement: `${path.join(workspacePnpmVirtualNodeModulesDir, dependencyName)}$1`,
  }));

const pnpmVirtualCjsInteropIncludes = pnpmVirtualCjsInteropDependencies.filter(
  (dependencyName) =>
    existsSync(path.join(rootNodeModulesDir, dependencyName)) ||
    existsSync(path.join(workspacePnpmVirtualNodeModulesDir, dependencyName)),
);

function getPackageRootName(dependencyName: string): string {
  if (dependencyName.startsWith('@')) {
    return dependencyName.split('/').slice(0, 2).join('/');
  }

  return dependencyName.split('/')[0] ?? dependencyName;
}

function isLocalNodeModuleDependency(dependencyName: string): boolean {
  const packageRootName = getPackageRootName(dependencyName);
  return (
    existsSync(path.join(rootNodeModulesDir, packageRootName, 'package.json')) ||
    existsSync(path.join(pnpmVirtualNodeModulesDir, packageRootName, 'package.json'))
  );
}

/**
 * For dependencies that are not hoisted into the root `node_modules` (common with
 * pnpm's strict linking for transitive deps of linked workspace packages), build a
 * Vite alias that points the bare specifier at the package's real location inside
 * `node_modules/.pnpm/node_modules`. Without this, Vite cannot resolve these deps and
 * `optimizeDeps.include` entries fail (and CJS-only deps break ESM interop at runtime).
 */
function buildVirtualStoreAliases(
  dependencyNames: readonly string[],
): { find: RegExp; replacement: string }[] {
  const packageRootNames = Array.from(
    new Set(dependencyNames.map(getPackageRootName)),
  );

  return packageRootNames
    .filter(
      (packageRootName) =>
        !existsSync(path.join(rootNodeModulesDir, packageRootName, 'package.json')) &&
        existsSync(path.join(pnpmVirtualNodeModulesDir, packageRootName, 'package.json')),
    )
    .map((packageRootName) => ({
      find: new RegExp(`^${escapeRegExp(packageRootName)}(\/.*)?$`),
      replacement: `${path.join(pnpmVirtualNodeModulesDir, packageRootName)}$1`,
    }));
}

// --- YChart virtual:git-info plugin for Storybook ---
function ychartGitInfoPlugin(): Plugin {
  const virtualModuleId = 'virtual:git-info';
  const resolvedVirtualModuleId = '\0' + virtualModuleId;

  return {
    name: 'ychart-git-info',
    resolveId(id) {
      if (id === virtualModuleId) {
        return resolvedVirtualModuleId;
      }
    },
    load(id) {
      if (id === resolvedVirtualModuleId) {
        let commitHash = 'storybook';
        let commitHashFull = 'storybook-dev';
        let repoUrl = 'https://github.com/mieweb/ychart';
        try {
          commitHash = execSync('git -C packages/ychart rev-parse --short HEAD').toString().trim();
          commitHashFull = execSync('git -C packages/ychart rev-parse HEAD').toString().trim();
        } catch { /* use defaults */ }
        return `export const commitHash = ${JSON.stringify(commitHash)};\nexport const commitHashFull = ${JSON.stringify(commitHashFull)};\nexport const repoUrl = ${JSON.stringify(repoUrl)};`;
      }
    },
  };
}

// YChart dependency names for optimizeDeps
const ychartDependencyNames = readDependencyNames('ychart');

// --- Loco live sync: dev-server-only proxy so the API key never reaches the browser bundle ---
// LOCO_* only: VITE_* vars are exposed to browser code, and the key must stay server-side.
const locoEnv = loadEnv('development', workspaceRoot, ['LOCO_']);
const locoServerUrl = (
  locoEnv.LOCO_SERVER_URL ||
  'https://loco.os.mieweb.org'
).replace(/\/$/, '');
const locoApiKey = locoEnv.LOCO_API_KEY || '';

function locoDevProxyPlugin(): Plugin {
  const upstream = (pathAndQuery: string, init: RequestInit = {}) =>
    fetch(`${locoServerUrl}${pathAndQuery}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': locoApiKey,
      },
    });

  // The runtime only loads http(s) file packs, so assemble one from live translations.
  async function buildLivePack() {
    const langRes = await upstream('/api/languages');
    if (!langRes.ok) throw new Error(`languages ${langRes.status}`);
    const languages = (await langRes.json()) as Array<{
      code: string;
      name?: string;
      dir?: string;
    }>;
    const translations: Record<string, unknown> = {};
    await Promise.all(
      languages.map(async ({ code }) => {
        const res = await upstream(
          `/api/translations?lang=${encodeURIComponent(code)}`,
        );
        if (!res.ok) throw new Error(`translations (${code}) ${res.status}`);
        translations[code] = await res.json();
      }),
    );
    return {
      languages: Object.keys(translations).sort(),
      languageNames: Object.fromEntries(
        languages.map((l) => [l.code, l.name || l.code]),
      ),
      languageDirections: Object.fromEntries(
        languages.map((l) => [l.code, l.dir === 'rtl' ? 'rtl' : 'ltr']),
      ),
      translations,
      timestamp: Date.now(),
    };
  }

  // The proxy injects the developer's key, so only serve the local Storybook page:
  // a loopback peer (Storybook also listens on the LAN), a loopback Host (blocks DNS
  // rebinding), same-origin fetch metadata, and a matching Origin. POSTs must carry
  // Origin, otherwise any site could add text via a simple form POST.
  const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
  const loopbackPeers = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
  function isLocalRequest(req: {
    method?: string;
    headers: Record<string, string | string[] | undefined>;
    socket: { remoteAddress?: string };
  }) {
    if (!loopbackPeers.has(req.socket.remoteAddress ?? '')) return false;
    const host = req.headers.host;
    if (typeof host !== 'string') return false;
    let hostname: string;
    try {
      hostname = new URL(`http://${host}`).hostname;
    } catch {
      return false;
    }
    if (!loopbackHosts.has(hostname)) return false;

    const fetchSite = req.headers['sec-fetch-site'];
    if (typeof fetchSite === 'string' && fetchSite !== 'same-origin') return false;

    const origin = req.headers.origin;
    if (typeof origin !== 'string') return req.method === 'GET';
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }

  return {
    name: 'loco-dev-proxy',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__loco', async (req, res) => {
        const send = (status: number, body: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(typeof body === 'string' ? body : JSON.stringify(body));
        };
        if (!isLocalRequest(req)) {
          return send(403, { error: 'Loco proxy only serves the local Storybook origin.' });
        }
        try {
          if (req.method === 'GET' && req.url === '/pack.json') {
            return send(200, await buildLivePack());
          }
          if (req.method === 'GET' && req.url === '/api/languages') {
            const upstreamRes = await upstream('/api/languages');
            return send(upstreamRes.status, await upstreamRes.text());
          }
          if (req.method === 'POST' && req.url === '/api/textnodes') {
            const chunks: Buffer[] = [];
            for await (const chunk of req) chunks.push(chunk as Buffer);
            const upstreamRes = await upstream('/api/textnodes', {
              method: 'POST',
              body: Buffer.concat(chunks).toString('utf8'),
            });
            return send(upstreamRes.status, await upstreamRes.text());
          }
          return send(404, { error: 'Not found' });
        } catch (error) {
          return send(502, { error: (error as Error).message });
        }
      });
    },
  };
}

const directoryStoryFiles: Record<string, string> = {
  ehr: '../src/components/EntitySearch/EntitySearch.stories.tsx',
  device: '../src/components/EntitySearch/EntitySearch.device.stories.tsx',
};
const directoryStory = directoryStoryFiles[process.env.ENTITY_SEARCH_STORYBOOK ?? ''];

const config: StorybookConfig = {
  managerHead: (head) => {
    let commit = process.env.CF_PAGES_COMMIT_SHA || process.env.GITHUB_SHA;
    if (!commit) {
      try {
        commit = execSync('git rev-parse HEAD', { cwd: workspaceRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      } catch {
        // Source archives may have no Git metadata.
      }
    }
    const timestamp = `<meta name="storybook-built-at" content="${new Date().toISOString()}" />`;
    return head + timestamp + (commit && /^[a-f0-9]{40}$/i.test(commit)
      ? `<meta name="storybook-build-commit" content="${commit}" />` : '');
  },
  stories: directoryStory ? [directoryStory] : [
    '../src/**/*.mdx',
    '../src/**/*.stories.@(js|jsx|mjs|ts|tsx)',
    '../packages/datavis/stories/**/*.stories.@(js|jsx|mjs|ts|tsx)',
  ],
  // Deprecated/retired entries are hidden from both the sidebar tree and
  // search (one filtered dataset drives both — there is no search-only mode).
  // Their docs pages stay built and reachable by direct URL; the Deprecated
  // catalog page (src/catalog/Deprecated.mdx, the one entry left under the
  // Deprecated root) is the findable directory of what's hidden (mieweb/ui#731).
  tags: {
    'maturity:deprecated': { excludeFromSidebar: true },
    'maturity:retired': { excludeFromSidebar: true },
  },
  addons: [
    '@storybook/addon-a11y',
    {
      name: '@storybook/addon-docs',
      options: {
        // GFM tables for the family Overview pages in src/catalog/*.mdx
        mdxPluginOptions: { mdxCompileOptions: { remarkPlugins: [remarkGfm] } },
      },
    },
  ],
  framework: {
    name: '@storybook/react-vite',
    options: {},
  },
  docs: {},
  typescript: {
    reactDocgen: 'react-docgen-typescript',
  },
  staticDirs: [
    './public',
    { from: '../node_modules/@kerebron/wasm/assets', to: '/kerebron-wasm' },
    // Serve the exported Loco translation pack so the Loco runtime can load it
    // in file (package) mode: Loco.init({ file: '/i18n/i18n-translations.json' })
    { from: './loco/static', to: '/i18n' },
  ],
  async viteFinal(config, { configType }) {
    const optimizeDepNames = [
      ...datavisDependencyNames,
      ...datavisCjsInteropDependencies,
      ...datavisLegacySubpathDependencies,
      ...ychartDependencyNames,
    ];

    config.resolve ??= {};
    config.resolve.alias = [
      ...(Array.isArray(config.resolve.alias)
        ? config.resolve.alias
        : config.resolve.alias
          ? [config.resolve.alias]
          : []),
      ...localUiAliases,
      ...buildVirtualStoreAliases(optimizeDepNames),
      ...pnpmVirtualCjsInteropAliases,
      ...esheetSourceAliases,
    ];
    config.resolve.dedupe = Array.from(
      new Set([
        ...(config.resolve.dedupe ?? []),
        '@mieweb/ui',
        'datavis-ace',
        'lucide-react',
        'react',
        'react-dom',
      ]),
    );

    // Add ychart virtual:git-info plugin
    config.plugins ??= [];
    (config.plugins as Plugin[]).push(ychartGitInfoPlugin());

    const locoLiveSync = configType === 'DEVELOPMENT' && Boolean(locoApiKey);
    if (locoLiveSync) (config.plugins as Plugin[]).push(locoDevProxyPlugin());

    // Define __YCHART_VERSION__ global for ychart
    config.define = {
      ...config.define,
      'import.meta.env.STORYBOOK_HAS_REGISTRATION_BUILDER': !directoryStory,
      __LOCO_LIVE_SYNC__: JSON.stringify(locoLiveSync),
      __YCHART_VERSION__: JSON.stringify(
        (() => {
          try {
            const pkg = JSON.parse(readFileSync(path.join(workspaceRoot, 'packages/ychart/package.json'), 'utf-8'));
            return pkg.version || '0.0.0';
          } catch { return '0.0.0-storybook'; }
        })()
      ),
    };

    config.esbuild = {
      ...config.esbuild,
      jsx: 'automatic',
      jsxImportSource: 'react',
    };

    config.optimizeDeps ??= {};
    config.optimizeDeps.force = true;
    config.optimizeDeps.include = Array.from(
      new Set([
        ...(config.optimizeDeps.include ?? []),
        ...optimizeDepNames,
      ].filter(isLocalNodeModuleDependency)),
    );
    config.optimizeDeps.include = Array.from(
      new Set([
        ...(config.optimizeDeps.include ?? []),
        ...pnpmVirtualCjsInteropIncludes,
      ]),
    );
    config.optimizeDeps.esbuildOptions = {
      ...config.optimizeDeps.esbuildOptions,
      jsx: 'automatic',
      jsxImportSource: 'react',
      plugins: [
        ...(config.optimizeDeps.esbuildOptions?.plugins ?? []),
        // Pre-bundled packages that import @mieweb/ui pull in its source, and esbuild cannot build
        // `?worker` imports; leave those to Vite's worker plugin.
        {
          name: 'vite-worker-imports',
          setup(build) {
            build.onResolve({ filter: /\?worker\b/ }, ({ path: id, resolveDir }) => {
              const [file, query] = id.split('?');
              const resolved = path.resolve(resolveDir, file);
              const withExtension =
                ['.ts', '.js', ''].map((ext) => resolved + ext).find(existsSync) ?? resolved;
              return { path: `/@fs${withExtension}?${query}`, external: true };
            });
          },
        },
      ],
    };

    return config;
  },
};

export default config;
