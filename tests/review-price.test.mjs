import { test } from 'node:test';
import assert from 'node:assert/strict';
import { priceDigits, formatPriceInput } from '../src/lib/review-price.ts';

test('review price accepts whole tugrik amounts, including pasted prices', () => {
  for (const value of ['019000', '19,000', '19 000 ₮', '₮19,000', '19\u00a0000']) {
    assert.equal(priceDigits(value), '19000');
    assert.equal(formatPriceInput(value), '19,000');
  }
  assert.equal(formatPriceInput(''), '');
});

test('invalid prices remain available for correction instead of silently changing the amount', () => {
  for (const value of ['-15000', '−15,000', '15.50', '15,50', '10-20', '19,000,', '12k']) {
    assert.equal(priceDigits(value), null);
    assert.equal(formatPriceInput(value), value);
  }
});
