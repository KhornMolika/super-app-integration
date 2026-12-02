import 'package:flutter/material.dart';
import 'package:fsa_superapp_miniapp_flutter_sdk/fsa_superapp_miniapp_flutter_sdk.dart' as sdk;

import 'bridge/capability_bridge.dart';
import 'bridge/capability_handlers.generated.dart';

/// Gives a Flutter package mini app its SDK context: `FSASuperApp.of(context)`
/// (or `MiniAppWidget`) then works inside it.
///
/// Capability calls go through the same [CapabilityBridge] as WebView mini
/// apps: the same handlers, the same Backoffice approval check and the same
/// error codes (the Mini App Contract, packages/contract/capabilities.json).
class FlutterMiniAppContextHost extends StatefulWidget {
  static Future<Map<String, dynamic>> Function(
    String capability, [
    Map<String, dynamic>? params,
  ])? invokerOf(BuildContext context) {
    final state =
        context.findAncestorStateOfType<_FlutterMiniAppContextHostState>();
    if (state == null) return null;
    return (String capability, [Map<String, dynamic>? params]) =>
        state._bridge.invoke(
          capability,
          params,
          buildContext: state.mounted ? state.context : null,
        );
  }
  const FlutterMiniAppContextHost({
    super.key,
    required this.miniAppId,
    this.miniAppName,
    required this.permissions,
    required this.getMiniAppToken,
    required this.child,
    this.handlers,
    this.confirmCapability,
  });

  final String miniAppId;
  final String? miniAppName;

  /// The app's declared capabilities, as the catalog sends them.
  final Object? permissions;

  /// The token exchange for this mini app (`MiniAppTokenService.exchange`).
  final Future<String> Function() getMiniAppToken;

  final Widget child;

  /// Override the registered handlers (tests).
  final List<CapabilityHandler>? handlers;

  /// Override the user-consent prompt (tests).
  final Future<bool> Function(BuildContext context, String miniAppId, String key)? confirmCapability;

  @override
  State<FlutterMiniAppContextHost> createState() => _FlutterMiniAppContextHostState();
}

class _FlutterMiniAppContextHostState extends State<FlutterMiniAppContextHost> implements sdk.SuperAppNavigation {
  late final CapabilityBridge _bridge;
  late final sdk.MiniAppContext _appCtx;

  @override
  void initState() {
    super.initState();
    _bridge = CapabilityBridge(
      miniAppId: widget.miniAppId,
      miniAppName: widget.miniAppName,
      approvedCapabilities: CapabilityBridge.approvedKeys(widget.permissions),
      capabilityPurposes: CapabilityBridge.purposesByKey(widget.permissions),
      handlers: widget.handlers ?? generatedCapabilityHandlers(),
      confirmCapability: widget.confirmCapability,
    );
    _appCtx = sdk.MiniAppContext(
      appId: widget.miniAppId,
      auth: sdk.SuperAppAuth(getToken: widget.getMiniAppToken),
      capabilities: sdk.SuperAppCapabilities(
        supportedCapabilities: _bridge.supportedCapabilities,
        // Handlers that show UI (the scanner) need a context under the Navigator
        invoke: (key, params) => _bridge.invoke(key, params, buildContext: mounted ? context : null),
      ),
      navigation: this,
    );
  }

  @override
  void close() {
    if (mounted) Navigator.of(context).maybePop();
  }

  @override
  void showToast(String message) {
    if (!mounted) return;
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) => sdk.MiniAppContextScope(appCtx: _appCtx, child: widget.child);
}
