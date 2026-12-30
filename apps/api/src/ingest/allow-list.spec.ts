import { senderAllowed } from '@zerodue/shared';
import { DEFAULT_ALLOW_LIST, effectiveAllowList } from './allow-list';

describe('effectiveAllowList', () => {
  it('gives accounts that still have the first default the current default', () => {
    expect(effectiveAllowList(['*-ICICIB', '*-ICICIT', '*-ICICIS'])).toBe(DEFAULT_ALLOW_LIST);
    expect(effectiveAllowList(null)).toBe(DEFAULT_ALLOW_LIST);
    expect(effectiveAllowList(undefined)).toBe(DEFAULT_ALLOW_LIST);
  });

  it('leaves a list the person chose alone, even an empty one', () => {
    expect(effectiveAllowList(['*-OTHERB'])).toEqual(['*-OTHERB']);
    expect(effectiveAllowList([])).toEqual([]);
  });

  it('covers the usual senders of the banks it names', () => {
    for (const sender of [
      'AX-ICICIT-S',
      'VM-ICICIB',
      'AD-SBIINB-S',
      'VK-SBIUPI',
      'JM-BOBSMS-S',
      'VM-BARODA',
      'AX-KVBANK-S',
      'VK-KARURB',
    ]) {
      expect(senderAllowed(sender, DEFAULT_ALLOW_LIST)).toBe(true);
    }
    expect(senderAllowed('AX-RANDOM-S', DEFAULT_ALLOW_LIST)).toBe(false);
  });
});
