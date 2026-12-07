import {
  checkNativeSdkCompatibility,
  compareIosVersions,
} from './native-sdk-compatibility.util';

describe('native-sdk-compatibility.util', () => {
  const hostTargets = {
    minSdkVersion: 24,
    targetSdkVersion: 36,
    minIosVersion: '13.0',
  };

  describe('compareIosVersions', () => {
    it('compares dotted iOS versions numerically', () => {
      expect(compareIosVersions('13.0', '13.0')).toBe(0);
      expect(compareIosVersions('12.4', '13.0')).toBeLessThan(0);
      expect(compareIosVersions('15.2', '13.0')).toBeGreaterThan(0);
      expect(compareIosVersions('13', '13.0.0')).toBe(0);
    });

    it('returns null for unparseable versions', () => {
      expect(compareIosVersions('invalid', '13.0')).toBeNull();
    });
  });

  describe('checkNativeSdkCompatibility', () => {
    it('passes when Android minSdkVersion and iOS MinimumOSVersion are within host targets', () => {
      const result = checkNativeSdkCompatibility(
        {
          androidPackageName: 'com.acme.wallet',
          minSdkVersion: 21,
          androidEntryDetection: 'contract',
          iosModuleName: 'AcmeWalletSDK',
          minIosVersion: '12.0',
          iosEntryDetection: 'contract',
        },
        hostTargets,
      );

      expect(result.compatible).toBe(true);
      expect(result.checks.every((c) => c.passed)).toBe(true);
    });

    it('fails when Android AAR minSdkVersion exceeds host minSdk', () => {
      const result = checkNativeSdkCompatibility(
        {
          platform: 'ANDROID',
          androidPackageName: 'com.acme.wallet',
          minSdkVersion: 26,
        },
        hostTargets,
      );

      expect(result.compatible).toBe(false);
      const check = result.checks.find((c) => c.code === 'ANDROID_MIN_SDK');
      expect(check?.passed).toBe(false);
      expect(check?.suggestion).toContain('<= 24');
    });

    it('fails when iOS XCFramework MinimumOSVersion exceeds host deployment target', () => {
      const result = checkNativeSdkCompatibility(
        {
          platform: 'IOS',
          iosModuleName: 'AcmeWalletSDK',
          minIosVersion: '15.0',
        },
        hostTargets,
      );

      expect(result.compatible).toBe(false);
      const check = result.checks.find((c) => c.code === 'IOS_MIN_OS');
      expect(check?.passed).toBe(false);
      expect(check?.suggestion).toContain('<= 13.0');
    });

    it('fails on reserved Android package or iOS module names', () => {
      const result = checkNativeSdkCompatibility(
        {
          androidPackageName: 'com.fsasuperapp.miniapp.native_sdk',
          iosModuleName: 'Runner',
        },
        hostTargets,
      );

      expect(result.compatible).toBe(false);
      expect(result.checks.find((c) => c.code === 'ANDROID_PACKAGE_CONFLICT')?.passed).toBe(false);
      expect(result.checks.find((c) => c.code === 'IOS_MODULE_CONFLICT')?.passed).toBe(false);
    });

    it('surfaces entry contract detection as non-blocking check item', () => {
      const result = checkNativeSdkCompatibility(
        {
          platform: 'ANDROID',
          androidPackageName: 'com.acme.wallet',
          minSdkVersion: 24,
          androidEntryDetection: 'none',
        },
        hostTargets,
      );

      expect(result.compatible).toBe(true);
      expect(result.checks.find((c) => c.code === 'ANDROID_ENTRY_CONTRACT')?.passed).toBe(false);
    });
  });
});
