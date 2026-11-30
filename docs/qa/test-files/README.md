# QA Test Files

Throwaway test files for [`../TESTER_GUIDE.md`](../TESTER_GUIDE.md). Delete any mini app you register with them when done.

| File | Method | Use | Expected |
| --- | --- | --- | --- |
| `ma_flutter_trust_regulator-1.1.2.zip` | Flutter Package | Version 1 (`ma_flutter_trust_regulator`, entry `TrustRegulatorAppEntry`, shows `v1.1.2`) | Scan passes |
| `ma_flutter_trust_regulator-1.1.3.zip` | Flutter Package | Version 2 (updates to `v1.1.3` + `secure_storage` probe) | Scan passes; updates & rolls back cleanly |
| `qa-native-sdk-1.0.0.aar` | Native SDK (Android) | Version 1 (`com.fsa.qa.nativesdk`, `QaNativeSdk`, shows `Version 1.0.0`) | Scan passes |
| `qa-native-sdk-1.0.1.aar` | Native SDK (Android) | Version 2 (shows `Version 1.0.1`) | Scan passes; updates & rolls back cleanly |
| `qa-native-sdk-1.0.0.xcframework.zip` | Native SDK (iOS) | iOS `.xcframework.zip` (`iosModuleName: QaNativeSdk`, `iosTypeName: QaNativeSdkView`) | Upload & `inspectIos` scan pass |
| `qa_prod_flutter_20261130_sec2-1.0.0.zip` | Flutter Package | Negative test (fake private key block) | Scan fails |
| `qa-nopubspec.zip` | Flutter Package | Negative test (no `pubspec.yaml`) | Continue stays blocked |
| `app-release.apk` | Deep Link (Android) | Dummy receiver app (`kh.gov.tax.etax`, scheme `cambodia-tax://`) | Launches from SuperApp when installed on Android |
