import test from 'node:test';
import assert from 'node:assert/strict';
import { endpoint } from './popup.mjs';

test('accepts a loopback or HTTPS origin and requests only its host permission', () => {
  assert.deepEqual(endpoint(' http://127.0.0.1:39291/ '), { base: 'http://127.0.0.1:39291', permission: 'http://127.0.0.1/*' });
  assert.deepEqual(endpoint('https://archive.example:8455'), { base: 'https://archive.example:8455', permission: 'https://archive.example/*' });
});

test('rejects insecure remote receivers, credentials, and ambiguous paths', () => {
  for (const input of ['http://archive.example', 'file:///etc/hosts', 'https://archive.example/save', 'https://archive.example/?q=1', 'https://archive.example/#x', 'https://user@archive.example']) {
    assert.throws(() => endpoint(input));
  }
});
