import 'dart:convert';

import 'package:flutter/material.dart';

import 'capabilities.generated.dart';
import 'miniapp_context.dart';
import 'miniapp_widget.dart';

/// Runs a mini app on its own (`flutter run`, hot reload) with a pretend Super
/// App: the same capability keys and error codes as the real one, answering
/// with the sample results from the Mini App Contract.
class FSAMiniAppSandboxRunner extends StatefulWidget {
  final Widget miniApp;
  final SuperAppUser mockUser;

  /// Capabilities the pretend Super App offers. Leave one out to test your
  /// "not available" path. Default: all of them.
  final List<String> mockCapabilities;

  /// Your own answers for some capabilities (key -> data), instead of the samples.
  final Map<String, Object?> mockResults;

  const FSAMiniAppSandboxRunner({
    super.key,
    required this.miniApp,
    this.mockUser = const SuperAppUser(
      id: 'mock_user_001',
      displayName: 'Dev Sandbox User',
      email: 'developer@fintechcenterfsa.com',
    ),
    this.mockCapabilities = CapabilityKeys.all,
    this.mockResults = const {},
  });

  @override
  State<FSAMiniAppSandboxRunner> createState() => _FSAMiniAppSandboxRunnerState();
}

class _FSAMiniAppSandboxRunnerState extends State<FSAMiniAppSandboxRunner> implements SuperAppNavigation {
  final _messenger = GlobalKey<ScaffoldMessengerState>();
  final Map<String, String> _secureStorage = {};

  Future<Map<String, Object?>> _invoke(String key, Map<String, dynamic> params) async {
    Map<String, Object?> fail(String code, String message) => {
          'ok': false,
          'error': {'code': code, 'message': message, 'supportedCapabilities': widget.mockCapabilities},
        };
    if (!CapabilityKeys.all.contains(key)) {
      return fail(CapabilityErrorCodes.unsupported, 'The Super App does not support "$key".');
    }
    if (!widget.mockCapabilities.contains(key)) {
      return fail(CapabilityErrorCodes.notApproved, 'This mini app is not approved to use "$key".');
    }
    if (widget.mockResults.containsKey(key)) return {'ok': true, 'data': widget.mockResults[key]};
    if (key == CapabilityKeys.secureStorage) {
      final k = params['key'] as String?;
      if (k == null || k.isEmpty) return fail(CapabilityErrorCodes.invalidParams, 'key is required.');
      switch (params['action']) {
        case 'get':
          return {'ok': true, 'data': {'value': _secureStorage[k]}};
        case 'set':
          _secureStorage[k] = '${params['value']}';
          return {'ok': true, 'data': {'ok': true}};
        case 'delete':
          _secureStorage.remove(k);
          return {'ok': true, 'data': {'ok': true}};
      }
      return fail(CapabilityErrorCodes.invalidParams, 'action must be "get", "set" or "delete".');
    }
    return {'ok': true, 'data': capabilityExamples[key]};
  }

  /// An unsigned token naming the mock user (the sandbox has no server to sign it).
  String get _mockToken {
    String part(Object json) => base64Url.encode(utf8.encode(jsonEncode(json))).replaceAll('=', '');
    final u = widget.mockUser;
    final claims = {
      'sub': u.id,
      'name': u.displayName,
      'email': u.email,
      'aud': 'sandbox_local_miniapp',
      'exp': DateTime.now().add(const Duration(minutes: 10)).millisecondsSinceEpoch ~/ 1000,
    };
    return '${part({'alg': 'none', 'typ': 'JWT'})}.${part(claims)}.sandbox';
  }

  @override
  void close() => _messenger.currentState?.showSnackBar(
        const SnackBar(content: Text('[Sandbox] close(): in the Super App this returns to the home screen.')),
      );

  @override
  void showToast(String message) =>
      _messenger.currentState?.showSnackBar(SnackBar(content: Text('[Toast] $message')));

  @override
  Widget build(BuildContext context) {
    final appCtx = MiniAppContext(
      appId: 'sandbox_local_miniapp',
      auth: SuperAppAuth(getToken: () async => _mockToken),
      capabilities: SuperAppCapabilities(invoke: _invoke, supportedCapabilities: widget.mockCapabilities),
      navigation: this,
    );

    return MaterialApp(
      title: 'FSA Super App Sandbox',
      debugShowCheckedModeBanner: false,
      scaffoldMessengerKey: _messenger,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF0284C7)),
        useMaterial3: true,
      ),
      home: MiniAppContextScope(appCtx: appCtx, child: widget.miniApp),
    );
  }
}
