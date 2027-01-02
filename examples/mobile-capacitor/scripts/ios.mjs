import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { nativeRuntime } from './runtime.mjs';

if (!existsSync('dist/storybook.html')) {
  throw new Error('Run npm run build before syncing the iOS app.');
}
const run = (command, ...args) =>
  execFileSync(command, args, { stdio: 'inherit' });
const feed = process.env.MOBILE_FEED_URL || '';
const publicKey = process.env.MOBILE_PUBLIC_KEY || '';
if (feed || publicKey) {
  const url = new URL(feed);
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (
    (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !/^[a-zA-Z0-9+/]{43}=$/.test(publicKey)
  ) {
    throw new Error(
      'Set MOBILE_FEED_URL to a trusted HTTPS directory and MOBILE_PUBLIC_KEY to its Ed25519 public key.'
    );
  }
}
// npm packs file: dependencies. Refresh edits to the local Swift package too.
for (const file of readdirSync('native').filter((name) =>
  name.endsWith('.swift')
)) {
  cpSync(`native/${file}`, `node_modules/@mieweb/mobile-builds/${file}`);
}
if (!existsSync('ios')) {
  run('cap', 'add', 'ios', '--packagemanager', 'SPM');
  const project = 'ios/App/App.xcodeproj/project.pbxproj';
  writeFileSync(
    project,
    readFileSync(project, 'utf8').replaceAll(
      /IPHONEOS_DEPLOYMENT_TARGET = [\d.]+;/g,
      'IPHONEOS_DEPLOYMENT_TARGET = 16.4;'
    )
  );
}
const plist = 'ios/App/App/Info.plist';
const scene = 'ios/App/App/SceneDelegate.swift';
const template = readFileSync(scene, 'utf8');
if (!template.includes('PreviewController()')) {
  if (!template.includes('rootViewController = CAPBridgeViewController()')) {
    throw new Error('The Capacitor SceneDelegate template has changed.');
  }
  writeFileSync(
    scene,
    'import MiewebMobileBuilds\n' +
      template
        .replace(
          'rootViewController = CAPBridgeViewController()',
          'rootViewController = PreviewController()'
        )
        .replace(
          'window?.makeKeyAndVisible()',
          `window?.makeKeyAndVisible()
        if let url = connectionOptions.urlContexts.first?.url {
            DispatchQueue.main.async { (self.window?.rootViewController as? PreviewController)?.preview(url) }
        }`
        )
        .replace(
          'SceneDelegateProxy.shared.scene(scene, openURLContexts:',
          `if let url = URLContexts.first?.url { (window?.rootViewController as? PreviewController)?.preview(url) }
        SceneDelegateProxy.shared.scene(scene, openURLContexts:`
        )
  );
}
run(
  'plutil',
  '-replace',
  'CFBundleURLTypes',
  '-json',
  '[{"CFBundleURLSchemes":["mieui"]}]',
  plist
);
for (const [key, purpose] of Object.entries({
  MobileRuntime: nativeRuntime(),
  MobileFeedURL: feed,
  MobilePublicKey: publicKey,
  NSCameraUsageDescription: 'Record a video in the Pulse playground.',
  NSMicrophoneUsageDescription: 'Include sound in a Pulse recording.',
  NSPhotoLibraryUsageDescription: 'Choose clips to edit in Pulse.',
  NSPhotoLibraryAddUsageDescription:
    'Save your exported Pulse video to Photos.',
})) {
  run('plutil', '-replace', key, '-string', purpose, plist);
}
run(
  'plutil',
  '-replace',
  'UIViewControllerBasedStatusBarAppearance',
  '-bool',
  'YES',
  plist
);
run(
  'plutil',
  '-replace',
  'LSApplicationQueriesSchemes',
  '-json',
  '["pulsecam"]',
  plist
);
run('cap', 'sync', 'ios');
