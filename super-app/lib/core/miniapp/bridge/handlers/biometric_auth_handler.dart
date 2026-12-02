import 'package:local_auth/local_auth.dart';

import '../capability_bridge.dart';

/// `biometric_auth`: asks the user to confirm with fingerprint, face or device PIN.
///
/// Params: `{ reason?: string, biometricOnly?: boolean }`.
/// Returns `{ authenticated: true }`; a refusal is an error, never `false`.
class BiometricAuthHandler extends CapabilityHandler {
  @override
  String get key => 'biometric_auth';

  @override
  Future<Object?> handle(Map<String, dynamic> params, BridgeContext ctx) async {
    final auth = LocalAuthentication();
    if (!await auth.isDeviceSupported()) {
      throw const BridgeException(BridgeErrorCode.unavailable, 'This device has no biometric or screen-lock support.');
    }
    final reason = params['reason'] is String && (params['reason'] as String).trim().isNotEmpty
        ? (params['reason'] as String).trim()
        : 'Confirm it is you';

    try {
      final ok = await auth.authenticate(
        localizedReason: reason,
        biometricOnly: params['biometricOnly'] == true,
      );
      if (!ok) throw const BridgeException(BridgeErrorCode.cancelled, 'Authentication was not completed.');
      return {'authenticated': true};
    } on LocalAuthException catch (e) {
      throw switch (e.code) {
        LocalAuthExceptionCode.userCanceled ||
        LocalAuthExceptionCode.systemCanceled ||
        LocalAuthExceptionCode.timeout ||
        LocalAuthExceptionCode.userRequestedFallback =>
          const BridgeException(BridgeErrorCode.cancelled, 'Authentication was cancelled.'),
        LocalAuthExceptionCode.noBiometricHardware ||
        LocalAuthExceptionCode.noBiometricsEnrolled ||
        LocalAuthExceptionCode.noCredentialsSet ||
        LocalAuthExceptionCode.biometricHardwareTemporarilyUnavailable =>
          BridgeException(BridgeErrorCode.unavailable, e.description ?? 'Biometric authentication is not set up.'),
        LocalAuthExceptionCode.temporaryLockout || LocalAuthExceptionCode.biometricLockout =>
          const BridgeException(BridgeErrorCode.permissionDenied, 'Too many attempts; biometrics are locked for now.'),
        _ => BridgeException(BridgeErrorCode.error, e.description ?? 'Authentication failed.'),
      };
    }
  }
}
