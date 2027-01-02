// Run only from the trusted publisher checkout, never from a PR artifact.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const { MOBILE_PR: pr, MOBILE_SHA: sha } = process.env;
assert.match(pr, /^(0|[1-9]\d*)$/);
assert.match(sha, /^[a-f0-9]{40}$/);
const main = pr === '0';
const ref = main ? 'commits/main' : 'pulls/' + pr;
const target = JSON.parse(
  execFileSync('gh', ['api', 'repos/mieweb/ui/' + ref], {
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      GH_TOKEN: process.env.GH_TOKEN,
    },
  })
);
if (!main) assert.equal(target.state, 'open');
assert.equal(
  main ? target.sha : target.head.sha,
  sha,
  'The reviewed head changed. Review the new commit before publishing.'
);
process.env.MOBILE_TITLE = main ? 'Main branch' : target.title;
process.env.MOBILE_AUTHOR = main
  ? (target.author?.login ?? 'mieweb')
  : target.user.login;
await import('./publish.mjs');
