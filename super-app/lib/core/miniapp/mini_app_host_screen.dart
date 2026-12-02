import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/config/app_config.dart';
import 'flutter_miniapp_context.dart';
import 'mini_app_registry.dart';
import 'token/mini_app_token.dart';
import 'widgets/mini_app_simulator_view.dart';
import 'widgets/native_sdk_simulator_view.dart';
import 'widgets/deep_link_simulator_view.dart';
import 'widgets/miniapp_iframe.dart';

class MiniAppHostScreen extends ConsumerStatefulWidget {
  final String appId;
  final dynamic appData;
  final Map<String, String>? queryParams;

  const MiniAppHostScreen({
    super.key,
    required this.appId,
    this.appData,
    this.queryParams,
  });

  @override
  ConsumerState<MiniAppHostScreen> createState() => _MiniAppHostScreenState();
}

class _MiniAppHostScreenState extends ConsumerState<MiniAppHostScreen> {
  @override
  Widget build(BuildContext context) {
    final qp = widget.queryParams ?? {};
    final String queryPkg = (qp['pkg'] ?? qp['package'] ?? qp['packageName'] ?? '').trim();
    final String queryName = (qp['name'] ?? qp['title'] ?? '').trim();
    final String queryMethod = (qp['method'] ?? '').trim();
    final String queryUrl = (qp['url'] ?? qp['webUrl'] ?? '').trim();
    final String queryToken = (qp['token'] ?? '').trim();

    if (queryToken.isNotEmpty) {
      final tokenService = ref.read(miniAppTokenServiceProvider);
      tokenService.setPreviewToken(widget.appId, queryToken);
      tokenService.setPreviewToken('*', queryToken);
    }

    Map<String, dynamic> app = widget.appData is Map<String, dynamic>
        ? widget.appData
        : (widget.appData is Map ? Map<String, dynamic>.from(widget.appData) : {});

    if (app.isEmpty && widget.appId.isNotEmpty) {
      final catalogAsync = ref.watch(miniAppsProvider(''));
      final found = catalogAsync.asData?.value.items.where((a) => a.appId == widget.appId || a.id == widget.appId).firstOrNull;
      if (found != null) {
        app = {
          'appId': found.appId,
          'name': found.name,
          'shortDescription': found.description,
          'fullDescription': found.fullDescription,
          'logo': found.logo,
          'category': found.category,
          'integrationMethod': found.integrationMethod,
          'integrationConfig': found.integrationConfig,
          'permissions': found.permissions,
          'termsAndConditions': found.termsAndConditions,
          'privacyPolicy': found.privacyPolicy,
          'status': found.status,
          'isNativeSdk': found.isNativeSdk,
        };
      } else if (queryPkg.isNotEmpty || queryName.isNotEmpty || queryUrl.isNotEmpty) {
        app = {
          'appId': widget.appId,
          'name': queryName.isNotEmpty ? queryName : widget.appId,
          'integrationMethod': queryMethod.isNotEmpty ? queryMethod : 'FLUTTER_PACKAGE',
          'integrationConfig': {
            'packageName': queryPkg,
            'webUrl': queryUrl,
            'url': queryUrl,
          },
        };
      }
    }

    if (queryToken.isNotEmpty && app['appId'] != null) {
      ref.read(miniAppTokenServiceProvider).setPreviewToken(app['appId'].toString(), queryToken);
    }

    final String name = (app['name'] ?? widget.appId).toString();
    final String method = (app['integrationMethod'] ?? 'FLUTTER_PACKAGE').toString().toUpperCase();
    final config = app['integrationConfig'];
    final String packageName = (config is Map ? (config['packageName'] ?? '') : '').toString();
    final String webUrl = (config is Map
        ? (config['webUrl'] ??
            config['productionUrl'] ??
            config['testingUrl'] ??
            config['url'] ??
            config['bundleUrl'] ??
            '')
        : '').toString();

    // 1. WEB / HTML5 MINI APP
    if (method == 'WEB_SANDBOX' || method == 'HTML5' || method == 'WEBVIEW') {
      String effectiveUrl = webUrl.isNotEmpty
          ? webUrl
          : '${AppConfig.apiBaseUrl.replaceAll(RegExp(r'/api/?$'), '')}/superapp-sandbox/';
      final backendUri = Uri.tryParse(AppConfig.apiBaseUrl);
      final hostIp = backendUri?.host;
      if (hostIp != null && hostIp.isNotEmpty && hostIp != 'localhost' && hostIp != '127.0.0.1') {
        effectiveUrl = effectiveUrl
            .replaceAll('localhost', hostIp)
            .replaceAll('127.0.0.1', hostIp);
      }
      return Scaffold(
        appBar: AppBar(
          title: Text(name, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          backgroundColor: Colors.white,
          leading: IconButton(
            icon: const Icon(Icons.arrow_back),
            onPressed: () => context.pop(),
          ),
        ),
        body: createMiniAppIFrame(
          viewId: 'miniapp_frame_${widget.appId}',
          url: effectiveUrl,
          permissions: app['permissions'],
          miniAppId: widget.appId,
          miniAppName: name,
          getMiniAppToken: () => ref.read(miniAppTokenServiceProvider).exchange(widget.appId),
        ),
      );
    }

    // 2. FLUTTER PACKAGE MINI APP
    final candidateKeys = <String>{
      for (final raw in [
        queryPkg,
        packageName,
        (app['appId'] ?? '').toString(),
        (app['id'] ?? '').toString(),
        widget.appId,
        name,
        queryName,
      ])
        if (raw.trim().isNotEmpty) raw.trim(),
    }.toList();

    String? matchedKey;
    for (final key in candidateKeys) {
      if (MiniAppRegistry.isRegistered(key)) {
        matchedKey = key;
        break;
      }
    }

    if (matchedKey != null) {
      final appId = (app['appId'] ?? widget.appId).toString();
      return ProviderScope(
        child: FlutterMiniAppContextHost(
          miniAppId: appId,
          miniAppName: name,
          permissions: app['permissions'],
          getMiniAppToken: () => ref.read(miniAppTokenServiceProvider).exchange(appId),
          child: Builder(
            builder: (innerCtx) {
              final childWidget = MiniAppRegistry.build(matchedKey!, innerCtx, app);
              if (childWidget == null) {
                return method == 'NATIVE_SDK' ? DynamicNativeSdkSimulatorView(app: app) : MiniAppSimulatorView(app: app);
              }
              return childWidget;
            },
          ),
        ),
      );
    }

    // 3. Native SDK Dynamic Capability Simulator
    if (method == 'NATIVE_SDK') {
      return ProviderScope(
        child: DynamicNativeSdkSimulatorView(app: app),
      );
    }

    // 4. Deep Link Simulator & Handoff Screen
    if (method == 'DEEP_LINK') {
      return ProviderScope(
        child: DynamicDeepLinkSimulatorView(app: app),
      );
    }

    // 5. Flutter package that this Super App build does not contain: say so,
    // then show the capability simulator (not the app's real screens).
    return ProviderScope(
      child: Scaffold(
        body: Column(
          children: [
            _NotInThisBuildNotice(
              name: (app['name'] ?? widget.appId).toString(),
              candidateKeys: candidateKeys,
              registeredKeys: MiniAppRegistry.registeredKeys,
            ),
            Expanded(child: MiniAppSimulatorView(app: app)),
          ],
        ),
      ),
    );
  }
}

/// Shown when a Flutter mini app is not compiled into this Super App build.
class _NotInThisBuildNotice extends StatelessWidget {
  const _NotInThisBuildNotice({
    required this.name,
    this.candidateKeys = const [],
    this.registeredKeys = const [],
  });

  final String name;
  final List<String> candidateKeys;
  final List<String> registeredKeys;

  @override
  Widget build(BuildContext context) {
    final triedLabel = candidateKeys.isEmpty ? '(none)' : candidateKeys.join(', ');
    final registeredLabel = registeredKeys.isEmpty ? '(none)' : registeredKeys.join(', ');

    return SafeArea(
      bottom: false,
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
        decoration: const BoxDecoration(
          color: Color(0xFF1E293B),
          border: Border(bottom: BorderSide(color: Color(0xFFF59E0B), width: 2)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(Icons.info_outline, size: 18, color: Color(0xFFF59E0B)),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '$name is not in this Super App build, so this is a capability '
                    'simulator, not its real screens. Run a test build that includes '
                    'it to see the real app.',
                    style: const TextStyle(color: Color(0xFFE2E8F0), fontSize: 12, height: 1.4),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Tried keys: $triedLabel',
                    style: const TextStyle(color: Color(0xFF94A3B8), fontSize: 11, height: 1.3),
                  ),
                  Text(
                    'Registered in build: $registeredLabel',
                    style: const TextStyle(color: Color(0xFF94A3B8), fontSize: 11, height: 1.3),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
