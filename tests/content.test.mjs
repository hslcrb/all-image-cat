import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../content.js', import.meta.url), 'utf8');
const CAT_URL = 'chrome-extension://test/cat.webp';

function boot(documentElement = null) {
  const listeners = new Map();
  const catAsset = { srcset: 'photo.webp', removeAttribute() {} };
  const videoAsset = { srcset: 'unchanged', removeAttribute() {} };
  const audioAsset = { srcset: 'unchanged', removeAttribute() {} };
  let observed;
  const document = {
    documentElement,
    readyState: 'loading',
    addEventListener: (name, fn) => listeners.set(name, fn),
    createElement: () => ({}),
    querySelectorAll(selector) {
      if (selector === 'picture > source') return [catAsset];
      if (selector === 'source') return [catAsset, videoAsset, audioAsset];
      return [];
    },
  };
  runInNewContext(script, {
    document,
    chrome: { runtime: { getURL: () => CAT_URL } },
    MutationObserver: class {
      observe(target) {
        if (!target) throw new TypeError('Observer requires a Node');
        observed = target;
      }
    },
    IntersectionObserver: class {},
    HTMLImageElement: class {},
    window: { addEventListener() {} },
    setInterval: () => 1,
  });

  return { document, listeners, catAsset, videoAsset, audioAsset, observed };
}

test('observer can start at document_start before the HTML element exists', () => {
  const { document, observed } = boot();
  assert.equal(observed, document);
});

test('scans target picture sources but leave video and audio sources alone', () => {
  const { listeners, catAsset, videoAsset, audioAsset } = boot({ appendChild() {} });
  listeners.get('DOMContentLoaded')();

  assert.equal(catAsset.srcset, CAT_URL);
  assert.equal(videoAsset.srcset, 'unchanged');
  assert.equal(audioAsset.srcset, 'unchanged');
});
