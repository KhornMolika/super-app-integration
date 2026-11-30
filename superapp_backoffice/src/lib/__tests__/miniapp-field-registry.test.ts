import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { environmentChanges, INFO_FIELDS, LOCKED_FIELDS } from '../miniapp-field-registry';

const nova = {
  integrationMethod: 'WEBVIEW',
  targetAudience: 'ORGANIZATION_ONLY',
  permissions: [{ type: 'LOCATION' }],
  homeWidget: null,
  integrationConfigWebView: {
    productionUrl: 'https://mawebviewinsurance.vercel.app',
    allowedDomains: 'a.example, b.example',
    isDomainVerified: true,
  },
};

describe('miniapp-field-registry', () => {
  it('keeps identity out of the editable info fields', () => {
    for (const f of LOCKED_FIELDS) assert.ok(!(INFO_FIELDS as readonly string[]).includes(f));
    assert.ok(!(INFO_FIELDS as readonly string[]).includes('targetAudience'));
  });

  it('lists nothing when nothing changed (domain order and backend fields ignored)', () => {
    const draft = {
      ...nova,
      integrationConfigWebView: { ...nova.integrationConfigWebView, allowedDomains: ['b.example', 'a.example'], isDomainVerified: false },
    };
    assert.deepEqual(environmentChanges(nova, draft), []);
  });

  it('lists runtime fields, capabilities, home widget and audience with old and new values', () => {
    const draft = {
      ...nova,
      targetAudience: 'PUBLIC',
      permissions: [{ type: 'LOCATION' }, { type: 'CAMERA' }],
      homeWidget: { widgetClass: 'NovaWidget' },
      integrationConfigWebView: { ...nova.integrationConfigWebView, productionUrl: 'https://nova-v2.vercel.app' },
    };
    assert.deepEqual(environmentChanges(nova, draft), [
      { label: 'Production URL', from: 'https://mawebviewinsurance.vercel.app', to: 'https://nova-v2.vercel.app' },
      { label: 'Capabilities', from: '', to: '+ CAMERA' },
      { label: 'Home widget', from: 'none', to: 'NovaWidget' },
      { label: 'Audience', from: 'Own organization only', to: 'Public' },
    ]);
  });

  it('covers the Deep Link store links and Native SDK fields', () => {
    const dl = { integrationMethod: 'DEEP_LINK', integrationConfigDeepLink: { urlScheme: 'x://a', playStoreUrl: '' } };
    assert.deepEqual(
      environmentChanges(dl, { ...dl, integrationConfigDeepLink: { urlScheme: 'x://a', playStoreUrl: 'https://play.google.com/x' } }).map((c) => c.label),
      ['Google Play URL'],
    );
    const ns = { integrationMethod: 'NATIVE_SDK', integrationConfigNativeSdk: { androidArtifactFilename: 'a-1.0.aar' } };
    assert.deepEqual(
      environmentChanges(ns, { ...ns, integrationConfigNativeSdk: { androidArtifactFilename: 'a-1.1.aar' } }).map((c) => c.label),
      ['Android library (AAR)'],
    );
  });
});
