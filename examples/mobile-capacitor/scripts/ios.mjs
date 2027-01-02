import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

if (!existsSync('dist/storybook.html')) {
  throw new Error('Run npm run build before syncing the iOS app.');
}
const run = (command, ...args) =>
  execFileSync(command, args, { stdio: 'inherit' });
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
for (const [key, purpose] of Object.entries({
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
