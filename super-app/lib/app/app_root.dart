import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/network/network_status.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';
import 'package:mobile_super_app/core/update/remote_config_controller.dart';
import 'package:mobile_super_app/core/update/update_policy.dart';
import 'package:mobile_super_app/core/update/update_prompt.dart';
import 'package:mobile_super_app/features/account/presentation/change_password_screen.dart';
import 'package:mobile_super_app/features/auth/presentation/login_screen.dart';
import 'package:mobile_super_app/features/catalog/presentation/mini_app_availability.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';
import 'package:mobile_super_app/features/splash/splash_screen.dart';
import 'package:app_links/app_links.dart';

/// Incoming app links. Overridden in widget tests: the real stream needs the
/// app_links platform channel.
final appLinkStreamProvider = Provider<Stream<Uri>>(
  (ref) => AppLinks().uriLinkStream,
);

/// Shows the splash while the stored session is restored (and for a short
/// minimum time), then routes by session state: signed in -> Home,
/// otherwise -> Login. Sign-out and refresh failure land here too.
class AppRoot extends ConsumerStatefulWidget {
  const AppRoot({
    super.key,
    this.minSplash = const Duration(milliseconds: 1500),
  });

  final Duration minSplash;

  @override
  ConsumerState<AppRoot> createState() => _AppRootState();
}

class _AppRootState extends ConsumerState<AppRoot> {
  bool _minElapsed = false;
  Timer? _timer;
  StreamSubscription<Uri>? _linkSubscription;
  bool _updatePromptShown = false;

  @override
  void initState() {
    super.initState();
    _timer = Timer(widget.minSplash, () {
      if (mounted) setState(() => _minElapsed = true);
    });
    // Fire and forget: the status provider reports the outcome.
    unawaited(_restoreSession());
    ref.listenManual<UpdateRequirement>(
      updateRequirementProvider,
      (_, next) => _maybePromptUpdate(next),
      fireImmediately: true,
    );
    // A forced sign-out (expired, revoked, refresh rejected) must not leave
    // account pages, a mini app, screens pushed with Navigator, sheets or
    // dialogs stacked above Login.
    ref.listenManual<SessionStatus>(sessionStatusProvider, (previous, next) {
      if (previous == SessionStatus.signedIn &&
          next == SessionStatus.signedOut) {
        _dropRoutesAboveRoot();
      }
    });
    _initAppLinks();
  }

  /// Pops everything above the root page (go_router pages, pageless routes,
  /// sheets, dialogs), so this gate's Login is what shows.
  void _dropRoutesAboveRoot() {
    if (!mounted) return;
    Navigator.of(context).popUntil((r) => r.isFirst);
    final router = GoRouter.maybeOf(context);
    if (router != null &&
        router.routerDelegate.currentConfiguration.uri.path != '/') {
      router.go('/');
    }
  }

  void _maybePromptUpdate(UpdateRequirement requirement) {
    if (requirement != UpdateRequirement.optional || _updatePromptShown) return;
    final latest = ref
        .read(remoteConfigProvider)
        ?.forPlatform(defaultTargetPlatform)
        ?.latestVersion;
    if (latest == null ||
        ref.read(appPreferencesProvider).dismissedUpdateVersion == latest)
      return;
    _updatePromptShown = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) unawaited(showUpdateAvailableDialog(context, ref, latest));
    });
  }

  /// Loads the stored session, then refreshes it if it is about to expire.
  /// Offline keeps the user signed in (cached content); a rejected refresh
  /// token lands on Login with an "expired" notice.
  Future<void> _restoreSession() async {
    final session = ref.read(sessionManagerProvider);
    final previewCode = kIsWeb
        ? Uri.base.queryParameters['previewCode']?.trim()
        : null;
    if (previewCode != null && previewCode.isNotEmpty) {
      try {
        final result = await ref
            .read(authRepositoryProvider)
            .exchangePreviewCode(previewCode);
        await session.signIn(result.session);
        return;
      } catch (_) {
        // Expired/used preview code (e.g. browser refresh): fall back to stored session.
      }
    }
    await session.restore();
    await session.refreshIfNeeded();
  }

  void _initAppLinks() {
    _linkSubscription = ref.read(appLinkStreamProvider).listen((uri) {
      if (uri.scheme == 'superapp' && uri.host == 'miniapp') {
        final targetAppId = uri.queryParameters['id'];
        if (targetAppId != null) {
          _handleMiniAppDeepLink(targetAppId);
        }
      }
    });
  }

  Future<void> _handleMiniAppDeepLink(String appId) async {
    // The force-update gate hides this screen, but its link listener stays live.
    if (ref.read(updateRequirementProvider) == UpdateRequirement.required)
      return;
    final status = ref.read(sessionStatusProvider);
    if (status != SessionStatus.signedIn) return;

    final l = context.l10n;
    final shouldLaunch = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l.deepLinkLeaveTitle),
        content: Text(l.deepLinkLeaveBody),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: Text(l.commonCancel),
          ),
          ElevatedButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text(l.commonProceed),
          ),
        ],
      ),
    );

    if (shouldLaunch == true && mounted) {
      // Same as a Home tap while offline: say so instead of a doomed lookup.
      if (ref.read(networkStatusProvider) == NetworkState.offline) {
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(SnackBar(content: Text(l.offlineOpenMiniApp)));
        return;
      }
      final catalogRepo = ref.read(catalogRepositoryProvider);
      final app = await catalogRepo.getApp(appId);

      if (app == null) {
        if (mounted) {
          ScaffoldMessenger.of(
            context,
          ).showSnackBar(SnackBar(content: Text(l.deepLinkAppNotFound)));
        }
        return;
      }

      // Listed but needs a capability this Super App lacks (ADR-004 Section 5).
      if (app.isUnavailable) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(miniAppUnavailableMessage(l, app.availableFrom)),
            ),
          );
        }
        return;
      }

      final tncStore = ref.read(tncStoreProvider);
      final hasAccepted = await tncStore.hasAccepted(appId);

      if (!hasAccepted && app.termsAndConditions != null && mounted) {
        final accepted = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: Text(l.termsDialogTitle(app.name)),
            content: SingleChildScrollView(
              child: Text(app.termsAndConditions!),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(ctx).pop(false),
                child: Text(l.commonDecline),
              ),
              ElevatedButton(
                onPressed: () => Navigator.of(ctx).pop(true),
                child: Text(l.commonAccept),
              ),
            ],
          ),
        );
        if (accepted != true) return;
        await tncStore.setAccepted(appId);
      }

      if (mounted) {
        final outcome = await ref
            .read(nativeSdkServiceProvider)
            .launch(appId, className: app.nativeEntryClass);
        if (!outcome.ok && mounted) {
          final message = outcome.message(context.l10n);
          if (message != null) {
            ScaffoldMessenger.of(
              context,
            ).showSnackBar(SnackBar(content: Text(message)));
          }
        }
      }
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    _linkSubscription?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final status = ref.watch(sessionStatusProvider);
    if (!_minElapsed || status == SessionStatus.unknown) {
      return SplashScreen(
        duration: widget.minSplash,
        ready: status != SessionStatus.unknown,
      );
    }
    if (status != SessionStatus.signedIn) return const LoginScreen();
    // Signed in with a password someone else chose: nothing else until it is replaced
    if (ref.watch(mustChangePasswordProvider)) {
      return const ChangePasswordScreen(forced: true);
    }
    return const HomeScreen();
  }
}
