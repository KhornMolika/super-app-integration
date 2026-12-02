import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/core/config/app_config.dart';

void main() {
  String resolve(String defined, TargetPlatform p, {bool release = false}) =>
      AppConfig.resolveApiBaseUrl(
        defined: defined,
        platform: p,
        isRelease: release,
      );

  test('debug default targets the host backend per platform', () {
    expect(resolve('', TargetPlatform.android), 'http://10.0.2.2:3000');
    expect(resolve('', TargetPlatform.iOS), 'http://localhost:3000');
    expect(resolve('', TargetPlatform.macOS), 'http://localhost:3000');
  });

  test('an explicit API_BASE_URL always wins', () {
    expect(
      resolve('https://s7038027-3000.asse.devtunnels.ms', TargetPlatform.iOS),
      'https://s7038027-3000.asse.devtunnels.ms',
    );
    expect(
      resolve('https://api.example.com', TargetPlatform.android, release: true),
      'https://api.example.com',
    );
  });

  test(
    'release builds default to https://app.fintechcenterfsa.com/api when undefined',
    () {
      expect(
        resolve('', TargetPlatform.android, release: true),
        'https://app.fintechcenterfsa.com/api',
      );
      expect(
        resolve('  ', TargetPlatform.iOS, release: true),
        'https://app.fintechcenterfsa.com/api',
      );
    },
  );

  test(
    'build channel: the Jenkins define wins, else the Flutter build mode',
    () {
      String ch(String d, {required bool release}) =>
          AppConfig.resolveBuildChannel(defined: d, isRelease: release);
      expect(ch('debug', release: true), 'debug');
      expect(ch(' RELEASE ', release: false), 'release');
      expect(ch('', release: true), 'release');
      expect(ch('', release: false), 'debug');
      expect(ch('other', release: true), 'release');
    },
  );

  test('only the official build hides the server switch', () {
    expect(AppConfig.serverSwitchAllowedFor('release'), isFalse);
    expect(AppConfig.serverSwitchAllowedFor('debug'), isTrue);
  });
}
