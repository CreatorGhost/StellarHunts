import { configureTrustProxy, resolveTrustProxy } from './trust-proxy';

describe('resolveTrustProxy', () => {
  it.each([undefined, null, '', 'false', 'FALSE', '0', false])(
    'disables trust proxy for %p',
    (value) => {
      expect(resolveTrustProxy(value as never)).toBe(false);
    },
  );

  it('accepts boolean true', () => {
    expect(resolveTrustProxy('true')).toBe(true);
    expect(resolveTrustProxy(true)).toBe(true);
  });

  it('accepts a numeric hop count', () => {
    expect(resolveTrustProxy('1')).toBe(1);
    expect(resolveTrustProxy('2')).toBe(2);
    expect(resolveTrustProxy(3)).toBe(3);
  });

  it('accepts a single proxy address or keyword', () => {
    expect(resolveTrustProxy('loopback')).toBe('loopback');
  });

  it('accepts a comma-separated proxy list', () => {
    expect(resolveTrustProxy('loopback, 10.0.0.0/8')).toEqual([
      'loopback',
      '10.0.0.0/8',
    ]);
  });
});

describe('configureTrustProxy', () => {
  it('writes the resolved value to Express', () => {
    const app = { set: jest.fn() };

    configureTrustProxy(app, 'loopback');

    expect(app.set).toHaveBeenCalledWith('trust proxy', 'loopback');
  });
});
