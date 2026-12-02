import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../bridge/capability_bridge.dart';
import '../bridge/capability_handlers.generated.dart';
import '../token/mini_app_token.dart' show MiniAppTokenException, miniAppTokenClaims;

Widget buildPlatformIFrame({
  required String viewId,
  required String url,
  dynamic permissions,
  String? miniAppId,
  String? miniAppName,
  Future<String> Function()? getMiniAppToken,
}) {
  return NativeMiniAppWebView(
    url: url,
    miniAppId: miniAppId ?? viewId,
    miniAppName: miniAppName,
    approvedCapabilities: CapabilityBridge.approvedKeys(permissions),
    capabilityPurposes: CapabilityBridge.purposesByKey(permissions),
    getMiniAppToken: getMiniAppToken,
  );
}

class NativeMiniAppWebView extends StatefulWidget {
  const NativeMiniAppWebView({
    super.key,
    required this.url,
    required this.miniAppId,
    this.miniAppName,
    this.approvedCapabilities = const [],
    this.capabilityPurposes = const {},
    this.handlers,
    this.getMiniAppToken,
  });

  final String url;

  /// Which mini app runs here (keeps its secure storage apart from other apps).
  final String miniAppId;
  final String? miniAppName;

  /// Capabilities this mini app was approved for in the Backoffice.
  final List<String> approvedCapabilities;

  /// Declared purpose strings keyed by normalized capability key.
  final Map<String, String> capabilityPurposes;

  /// Override the registered handlers (tests).
  final List<CapabilityHandler>? handlers;

  /// A token only this mini app accepts (the Super App token exchange). Given
  /// to the page through FSASuperApp.getAuthToken(), never in the URL.
  final Future<String> Function()? getMiniAppToken;

  @override
  State<NativeMiniAppWebView> createState() => _NativeMiniAppWebViewState();
}

class _NativeMiniAppWebViewState extends State<NativeMiniAppWebView> {
  WebViewController? _controller;
  late CapabilityBridge _bridge;
  Uri? _origin;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _bridge = CapabilityBridge(
      miniAppId: widget.miniAppId,
      miniAppName: widget.miniAppName,
      approvedCapabilities: widget.approvedCapabilities,
      capabilityPurposes: widget.capabilityPurposes,
      handlers: widget.handlers ?? generatedCapabilityHandlers(),
    );
    _initController();
  }

  void _initController() {
    final uri = Uri.tryParse(widget.url);
    if (uri == null || (!uri.isScheme('http') && !uri.isScheme('https'))) {
      setState(() {
        _loading = false;
        _error = 'Invalid URL: ${widget.url}';
      });
      return;
    }
    _origin = uri;

    try {
      _controller = WebViewController()
        ..setJavaScriptMode(JavaScriptMode.unrestricted)
        ..addJavaScriptChannel('FSASuperAppChannel', onMessageReceived: _onBridgeMessage)
        ..setNavigationDelegate(
          NavigationDelegate(
            onPageStarted: (_) {
              if (mounted) setState(() => _loading = true);
              _injectFSASuperAppBridge();
            },
            onPageFinished: (_) {
              if (mounted) setState(() => _loading = false);
              _injectFSASuperAppBridge();
            },
            onWebResourceError: (error) {
              if (mounted) {
                setState(() {
                  _loading = false;
                  _error = error.description;
                });
              }
            },
          ),
        )
        ..loadRequest(uri);
    } catch (e) {
      setState(() {
        _loading = false;
        _error = e.toString();
      });
    }
  }

  /// The exchanged token (auth) or the user it names (profile). The profile is
  /// read from the token, so the page learns only what the server put in it.
  Future<Map<String, Object?>> _identityReply(bool wantToken) async {
    final getToken = widget.getMiniAppToken;
    if (getToken == null) {
      return {
        'ok': false,
        'error': {'code': BridgeErrorCode.unsupported, 'message': 'Sign-in is not available here.'},
      };
    }
    try {
      final token = await getToken();
      final claims = miniAppTokenClaims(token);
      if (wantToken) {
        final exp = claims['exp'];
        final expiresIn = exp is num
            ? (exp.toInt() - DateTime.now().millisecondsSinceEpoch ~/ 1000).clamp(0, 86400)
            : 600;
        return {
          'ok': true,
          'data': {'accessToken': token, 'tokenType': 'Bearer', 'expiresIn': expiresIn},
        };
      }
      return {
        'ok': true,
        'data': {
          'id': claims['sub'],
          'displayName': claims['name'],
          'email': claims['email'],
          if (claims['organizationName'] != null) 'organizationName': claims['organizationName'],
          if (claims['position'] != null) 'position': claims['position'],
        },
      };
    } on MiniAppTokenException catch (e) {
      return {
        'ok': false,
        'error': {
          'code': e.isForbidden ? BridgeErrorCode.notApproved : BridgeErrorCode.error,
          'message': e.message,
        },
      };
    } catch (_) {
      return {
        'ok': false,
        'error': {'code': BridgeErrorCode.error, 'message': 'Could not get a sign-in token from the Super App.'},
      };
    }
  }

  /// Only the mini app's own site may use the bridge, not a page it navigated to.
  Future<bool> _isOwnOrigin() async {
    final current = Uri.tryParse(await _controller?.currentUrl() ?? '');
    final origin = _origin;
    return current != null &&
        origin != null &&
        current.scheme == origin.scheme &&
        current.host == origin.host &&
        current.port == origin.port;
  }

  Future<void> _onBridgeMessage(JavaScriptMessage message) async {
    Map<String, dynamic> msg;
    try {
      msg = (jsonDecode(message.message) as Map).cast<String, dynamic>();
    } catch (_) {
      return;
    }

    if (msg['action'] == 'close') {
      if (mounted && Navigator.canPop(context)) Navigator.of(context).pop();
      return;
    }
    final action = msg['action'];
    if (action != 'capability' && action != 'auth' && action != 'profile') return;

    final id = msg['id'];
    if (id is! String && id is! num) return;
    Map<String, Object?> reply;
    if (!await _isOwnOrigin()) {
      reply = {
        'ok': false,
        'error': {
          'code': BridgeErrorCode.notApproved,
          'message': 'Only the mini app\'s own pages can use Super App features.',
          'capability': msg['key'],
        },
      };
    } else if (action == 'auth' || action == 'profile') {
      reply = await _identityReply(action == 'auth');
    } else {
      final params = msg['params'] is Map ? (msg['params'] as Map).cast<String, dynamic>() : null;
      reply = await _bridge.invoke(
        msg['key']?.toString() ?? '',
        params,
        buildContext: mounted ? context : null,
      );
    }
    await _controller
        ?.runJavaScript('window.FSASuperApp && window.FSASuperApp.__resolve(${jsonEncode(id)}, ${jsonEncode(reply)});')
        .catchError((_) {});
  }

  void _injectFSASuperAppBridge() {
    final supported = jsonEncode(_bridge.supportedCapabilities);
    final script = '''
      (function() {
        if (window.FSASuperApp && window.FSASuperApp.__initialized) return;
        var pending = {};
        var nextId = 1;

        function send(message) {
          var id = 'c' + (nextId++);
          message.id = id;
          return new Promise(function(resolve, reject) {
            pending[id] = { resolve: resolve, reject: reject };
            window.FSASuperAppChannel.postMessage(JSON.stringify(message));
          });
        }

        function call(key, params) {
          return send({ action: 'capability', key: key, params: params || {} });
        }

        window.FSASuperApp = {
          __initialized: true,
          sdkVersion: '1.0.0',
          hostVersion: '1.0.0',
          _supportedCapabilities: $supported,

          __resolve: function(id, reply) {
            var p = pending[id];
            if (!p) return;
            delete pending[id];
            if (reply && reply.ok) p.resolve(reply.data);
            else p.reject((reply && reply.error) || { code: 'CAPABILITY_ERROR', message: 'Unknown error' });
          },

          canIUse: function(capabilityKey) {
            var key = (capabilityKey || '').toLowerCase().trim();
            return Promise.resolve(this._supportedCapabilities.indexOf(key) !== -1);
          },

          requestCapability: function(capabilityKey, params) {
            return call((capabilityKey || '').toLowerCase().trim(), params);
          },

          getLocation: function(options) { return call('get_location', options); },
          scanQRCode: function() { return call('scan_qr_code'); },
          takePhoto: function(options) { return call('take_photo', options); },
          pickPhoto: function(options) { return call('photo_library', options); },
          authenticateBiometric: function(reason) { return call('biometric_auth', { reason: reason }); },
          readNfc: function(options) { return call('nfc', options); },
          getSecureStorage: function(key) {
            return call('secure_storage', { action: 'get', key: key }).then(function(r) { return r.value; });
          },
          setSecureStorage: function(key, value) {
            return call('secure_storage', { action: 'set', key: key, value: value }).then(function() {});
          },
          removeSecureStorage: function(key) {
            return call('secure_storage', { action: 'delete', key: key }).then(function() {});
          },

          // A token only this mini app accepts (10 minutes). Verify it on your
          // server against the Super App JWKS, checking aud = your app id.
          getAuthToken: function() { return send({ action: 'auth' }); },
          // The signed-in user, as named in that token.
          getUserProfile: function() { return send({ action: 'profile' }); },
          close: function() {
            window.FSASuperAppChannel.postMessage(JSON.stringify({ action: 'close' }));
          }
        };

        window.dispatchEvent(new Event('FSASuperAppBridgeReady'));
      })();
    ''';
    _controller?.runJavaScript(script).catchError((_) {});
  }

  @override
  Widget build(BuildContext context) {
    if (_error != null || _controller == null) {
      return Container(
        color: const Color(0xFF0F172A),
        padding: const EdgeInsets.all(24.0),
        child: Center(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Icon(Icons.language, size: 52, color: Color(0xFF38BDF8)),
              const SizedBox(height: 16),
              const Text(
                'MiniApp Web Portal',
                style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 8),
              Text(
                widget.url,
                textAlign: TextAlign.center,
                style: const TextStyle(color: Color(0xFF94A3B8), fontSize: 12),
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(
                  _error!,
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: Color(0xFFF87171), fontSize: 13),
                ),
              ],
              const SizedBox(height: 20),
              ElevatedButton.icon(
                onPressed: () {
                  setState(() {
                    _error = null;
                    _loading = true;
                  });
                  _initController();
                },
                icon: const Icon(Icons.refresh, size: 18),
                label: const Text('Retry'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF10B981),
                  foregroundColor: Colors.white,
                ),
              ),
            ],
          ),
        ),
      );
    }

    return Stack(
      children: [
        WebViewWidget(controller: _controller!),
        if (_loading)
          const Center(
            child: CircularProgressIndicator(color: Color(0xFF1B6329)),
          ),
      ],
    );
  }
}
