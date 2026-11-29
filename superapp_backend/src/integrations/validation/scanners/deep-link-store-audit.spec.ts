import { auditStoreUrls } from './deep-link-security.scanner';

describe('auditStoreUrls (Deep link store fallback audit)', () => {
  it('accepts the official store listings and an HTTPS web fallback', () => {
    expect(
      auditStoreUrls({
        playStoreUrl:
          'https://play.google.com/store/apps/details?id=kh.gov.tax.etax',
        appStoreUrl: 'https://apps.apple.com/app/id6448920192',
        webFallbackUrl: 'https://tax.gov.kh/app',
      }),
    ).toEqual([]);
  });

  it('accepts having no fallbacks at all', () => {
    expect(auditStoreUrls({ urlScheme: 'myapp://open' })).toEqual([]);
  });

  it('fails a "Play Store" link on another domain (found on prod)', () => {
    const f = auditStoreUrls({
      playStoreUrl: 'https://evil-not-a-store.example.com/app?id=x',
    });
    expect(f).toHaveLength(1);
    expect(f[0].title).toMatch(
      /Google Play Store link is not an official store URL/,
    );
  });

  it.each([
    'http://play.google.com/store/apps/details?id=x',
    'https://play.google.com.evil.example/x',
    'https://evilplay.google.com.example/x',
    'not a url',
  ])('fails %s', (url) => {
    expect(auditStoreUrls({ playStoreUrl: url })).toHaveLength(1);
  });

  it('fails an App Store link that is not on apps.apple.com / itunes.apple.com', () => {
    expect(
      auditStoreUrls({ appStoreUrl: 'https://apple.com.example/app/id1' }),
    ).toHaveLength(1);
    expect(
      auditStoreUrls({ appStoreUrl: 'https://itunes.apple.com/app/id1' }),
    ).toEqual([]);
  });

  it('fails a web fallback over plain HTTP', () => {
    const f = auditStoreUrls({ webFallbackUrl: 'http://example.com/app' });
    expect(f.map((x) => x.id)).toEqual(['STORE_URL_WEB_FALLBACK']);
  });
});
