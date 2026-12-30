import { describe, expect, it } from 'vitest';
import { parseSenderLines } from './senders';

describe('parseSenderLines', () => {
  it('keeps one name per line, trimmed, without blanks or repeats', () => {
    expect(parseSenderLines(' *-SBI* \n\n*-BOB*\n*-SBI*\n')).toEqual({
      list: ['*-SBI*', '*-BOB*'],
    });
  });

  it('refuses names that are too long or too many', () => {
    expect(parseSenderLines('x'.repeat(41))).toHaveProperty('problem');
    const many = Array.from({ length: 51 }, (_, i) => `*-B${i}*`).join('\n');
    expect(parseSenderLines(many)).toHaveProperty('problem');
  });
});
