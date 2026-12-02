import 'package:mobile_super_app/core/miniapp/token/mini_app_token.dart';
import 'package:mobile_super_app/core/native_sdk/native_sdk_launcher.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';
import 'package:mobile_super_app/l10n/app_localizations.dart';

enum NativeSdkFailure { sessionRefreshFailed, signedOut, unavailable, error }

class NativeSdkLaunchOutcome {
  const NativeSdkLaunchOutcome({required this.ok, this.failure, this.detail});

  /// The vendor flow was shown and dismissed normally.
  final bool ok;
  final NativeSdkFailure? failure;

  /// Vendor-supplied error text for [NativeSdkFailure.error].
  final String? detail;

  /// User-facing text when [ok] is false.
  String? message(AppLocalizations l10n) {
    switch (failure) {
      case null:
        return null;
      case NativeSdkFailure.sessionRefreshFailed:
        return l10n.nativeSdkRefreshFailed;
      case NativeSdkFailure.signedOut:
        return l10n.nativeSdkSignedOut;
      case NativeSdkFailure.unavailable:
        return l10n.nativeSdkUnavailable;
      case NativeSdkFailure.error:
        final d = detail;
        return d == null || d.isEmpty ? l10n.nativeSdkError : l10n.nativeSdkErrorDetail(d);
    }
  }
}

/// Launches a NATIVE_SDK mini-app with the signed-in identity.
class NativeSdkService {
  NativeSdkService({
    required this._launcher,
    required this._session,
    this._tokens,
  });

  final NativeSdkLauncher _launcher;
  final SessionProvider _session;

  /// Exchanges the session for a token only this mini app accepts. The vendor
  /// SDK gets that token, never the user's own Super App session token.
  final MiniAppTokenService? _tokens;

  /// [className]: the vendor's Android entry class from the catalog
  /// (see [NativeSdkLauncher.androidEntryClassOf]).
  Future<NativeSdkLaunchOutcome> launch(String appId, {String? className}) async {
    String? token;
    try {
      token = await _session.freshAccessToken();
    } catch (_) {
      return const NativeSdkLaunchOutcome(
        ok: false,
        failure: NativeSdkFailure.sessionRefreshFailed,
      );
    }
    final userId = _session.userId;
    if (token == null || userId == null) {
      return const NativeSdkLaunchOutcome(
        ok: false,
        failure: NativeSdkFailure.signedOut,
      );
    }
    var jwtToken = token;
    final tokens = _tokens;
    if (tokens != null) {
      try {
        jwtToken = await tokens.exchange(appId);
      } on MiniAppTokenException catch (e) {
        return NativeSdkLaunchOutcome(
          ok: false,
          failure: e.isForbidden ? NativeSdkFailure.error : NativeSdkFailure.sessionRefreshFailed,
          detail: e.isForbidden ? e.message : null,
        );
      } catch (_) {
        return const NativeSdkLaunchOutcome(ok: false, failure: NativeSdkFailure.sessionRefreshFailed);
      }
    }
    final result = await _launcher.present(
      appId: appId,
      userId: userId,
      jwtToken: jwtToken,
      className: className,
    );
    switch (result.status) {
      case NativeSdkStatus.completed:
        return const NativeSdkLaunchOutcome(ok: true);
      case NativeSdkStatus.unavailable:
        return const NativeSdkLaunchOutcome(
          ok: false,
          failure: NativeSdkFailure.unavailable,
        );
      case NativeSdkStatus.error:
        return NativeSdkLaunchOutcome(
          ok: false,
          failure: NativeSdkFailure.error,
          detail: result.error,
        );
    }
  }
}
