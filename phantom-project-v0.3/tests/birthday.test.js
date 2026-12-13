import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBirthday } from '../src/birthday.js';

test('parses DD/MM birthday dates', () => {
  assert.equal(parseBirthday('04/02'), '02-04');
  assert.equal(parseBirthday('my birthday is 04/02'), '02-04');
});

test('parses English month names in both orders', () => {
  assert.equal(parseBirthday('4 February'), '02-04');
  assert.equal(parseBirthday('February 4'), '02-04');
  assert.equal(parseBirthday('I was born on 14 August'), '08-14');
});

test('parses Bangla digits and month names', () => {
  assert.equal(parseBirthday('৪ ফেব্রুয়ারি'), '02-04');
  assert.equal(parseBirthday('আমার জন্মদিন ০৪/০২'), '02-04');
});

test('rejects invalid dates and unrelated text', () => {
  assert.equal(parseBirthday('31/02'), null);
  assert.equal(parseBirthday('not a date'), null);
  assert.equal(parseBirthday('32/13'), null);
});
