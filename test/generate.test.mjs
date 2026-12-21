import assert from 'node:assert/strict';
import test from 'node:test';
import { Tower } from '../tooling/helpers.js';

test('printed code ignores quote style and comments', () => {
  const tower = new Tower(`
    // built in
    const http = require('http'); // server
  `);

  assert.equal(
    tower.getVariable('http').compact,
    'const http=require("http");'
  );
});

test('a comment after a function does not break wrapping it', () => {
  const tower = new Tower(`
    function answer() {
      return 'yes';
    }
    // next step
  `);
  const source = tower.getFunction('answer').generate;

  assert.equal(Function(`return (${source});`)()(), 'yes');
});
