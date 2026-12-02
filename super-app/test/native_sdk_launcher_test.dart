import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/native_sdk/native_sdk_launcher.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  const channel = MethodChannel(NativeSdkLauncher.channelName);
  const spaClass = 'com.fintech.vendor.spa.SpaBookingSdk';

  tearDown(() => messenger.setMockMethodCallHandler(channel, null));

  Future<NativeSdkResult> present({String? className = spaClass, String userId = 'u1'}) =>
      NativeSdkLauncher().present(
        appId: 'spa-booking',
        userId: userId,
        jwtToken: 'jwt',
        className: className,
      );

  test('one shared channel for every native mini app', () {
    expect(NativeSdkLauncher.channelName, 'com.example.mobile_super_app/native_launcher');
  });

  test('entry class comes from the catalog config, per platform', () {
    const config = {
      'androidPackageName': 'com.fintech.vendor.spa',
      'androidObjectName': 'SpaBookingSdk',
      'iosModuleName': 'SpaKit',
      'iosTypeName': 'SpaBookingSDK',
    };
    expect(NativeSdkLauncher.entryClassOf(config, TargetPlatform.android), spaClass);
    expect(NativeSdkLauncher.entryClassOf(config, TargetPlatform.iOS), 'SpaKit.SpaBookingSDK');
    // An Android-only SDK has nothing to open on iOS
    expect(
      NativeSdkLauncher.entryClassOf({'androidPackageName': 'a', 'androidObjectName': 'B'}, TargetPlatform.iOS),
      isNull,
    );
    expect(NativeSdkLauncher.entryClassOf({'androidPackageName': 'x'}, TargetPlatform.android), isNull);
    expect(NativeSdkLauncher.entryClassOf(null), isNull);
  });

  test('sends app, class and identity to "present" and maps completed', () async {
    MethodCall? seen;
    messenger.setMockMethodCallHandler(channel, (c) async {
      seen = c;
      return {'status': 'completed'};
    });

    final result = await present();

    expect(result.isCompleted, isTrue);
    expect(seen?.method, 'present');
    expect(seen?.arguments, {
      'appId': 'spa-booking',
      'className': spaClass,
      'userId': 'u1',
      'jwtToken': 'jwt',
    });
  });

  test('maps "unavailable" (SDK not in this build)', () async {
    messenger.setMockMethodCallHandler(channel, (_) async => {'status': 'unavailable'});
    expect((await present()).status, NativeSdkStatus.unavailable);
  });

  test('no entry class: unavailable without calling the platform', () async {
    var called = false;
    messenger.setMockMethodCallHandler(channel, (_) async {
      called = true;
      return {'status': 'completed'};
    });
    expect((await present(className: null)).status, NativeSdkStatus.unavailable);
    expect(called, isFalse);
  });

  test('maps an error reply', () async {
    messenger.setMockMethodCallHandler(
        channel, (_) async => {'status': 'error', 'error': 'already in progress'});
    final result = await present();
    expect(result.status, NativeSdkStatus.error);
    expect(result.error, 'already in progress');
  });

  test('no platform handler (iOS today) maps to unavailable', () async {
    expect((await present()).status, NativeSdkStatus.unavailable);
  });

  test('maps PlatformException to error', () async {
    messenger.setMockMethodCallHandler(channel, (_) async {
      throw PlatformException(code: 'boom', message: 'vendor crashed');
    });
    final result = await present();
    expect(result.status, NativeSdkStatus.error);
    expect(result.error, 'vendor crashed');
  });

  test('rejects empty identity without calling the platform', () async {
    var called = false;
    messenger.setMockMethodCallHandler(channel, (_) async {
      called = true;
      return {'status': 'completed'};
    });
    expect((await present(userId: '')).status, NativeSdkStatus.error);
    expect(called, isFalse);
  });
}
