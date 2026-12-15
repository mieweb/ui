import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const head = readFileSync(
  new URL('../../.storybook/preview-head.html', import.meta.url),
  'utf8'
);
const script = head.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];

function initialLoad(storyId, hostname = 'preview.example.org') {
  const inserted = [];
  const window = { location: { hostname } };
  runInNewContext(script, {
    URLSearchParams,
    location: { search: `?id=${encodeURIComponent(storyId)}` },
    window,
    document: {
      createElement: () => ({}),
      getElementsByTagName: () => [
        {
          parentNode: {
            insertBefore: (element) => inserted.push(element),
          },
        },
      ],
    },
  });
  return { inserted, window };
}

for (const id of [
  'records-entity-search--playground',
  'records-entity-search--docs',
  'records-entity-search-device--personal-contacts',
  'records-entity-search-device--device-address-book',
  'records-entity-search-device--docs',
  'records-contact-import--writable-destinations',
  'records-contact-import--docs',
  'composite-forms-esheet-builder--contact-registration',
  'composite-forms-esheet-builder--docs',
]) {
  test(`production initial load excludes Clarity for ${id}`, () => {
    const { inserted, window } = initialLoad(id);
    assert.equal(inserted.length, 0);
    assert.equal(window.clarity, undefined);
  });
}

for (const id of [
  'actions-button--primary',
  'composite-forms-esheet-builder--default',
]) {
  test(`unrelated production story retains analytics: ${id}`, () => {
    const { inserted, window } = initialLoad(id);
    assert.equal(inserted.length, 1);
    assert.match(inserted[0].src, /^https:\/\/www\.clarity\.ms\/tag\//);
    assert.equal(typeof window.clarity, 'function');
  });
}

for (const hostname of ['localhost', '127.0.0.1']) {
  test(`local preview still excludes analytics: ${hostname}`, () => {
    assert.equal(
      initialLoad('actions-button--primary', hostname).inserted.length,
      0
    );
  });
}
