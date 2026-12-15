import { isNewer } from '../src/update';

describe('update checker', () => {
  it('compares versions', () => {
    expect(isNewer('1.4.2', '1.4.1')).toBe(true);
    expect(isNewer('v1.10.0', '1.9.9')).toBe(true);
    expect(isNewer('1.4.1', '1.4.1')).toBe(false);
    expect(isNewer('1.3.9', '1.4.0')).toBe(false);
    expect(isNewer('2.0.0', '1.99.99')).toBe(true);
  });
});
