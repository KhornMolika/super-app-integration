import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/platform/external_launcher.dart';
import 'package:mobile_super_app/core/update/remote_config_controller.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';
import 'package:webview_flutter/webview_flutter.dart';

enum LegalDoc { privacy, terms }

typedef LegalWebViewBuilder = Widget Function(Uri url);

/// Overridden in widget tests (a WebView needs the platform).
final legalWebViewBuilderProvider = Provider<LegalWebViewBuilder>((ref) => (url) => LegalWebView(url: url));

class LegalDocumentScreen extends ConsumerWidget {
  const LegalDocumentScreen({super.key, required this.doc});

  /// Null for an unknown document: the screen says it is not available.
  final LegalDoc? doc;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final cfg = ref.watch(remoteConfigProvider);
    final lang = Localizations.localeOf(context).languageCode;
    final raw = switch (doc) {
      LegalDoc.privacy => cfg?.privacyPolicyUrl.resolve(lang),
      LegalDoc.terms => cfg?.termsUrl.resolve(lang),
      null => null,
    };
    final url = raw == null ? null : Uri.tryParse(raw);
    final title = switch (doc) {
      LegalDoc.privacy => l.legalPrivacyPolicy,
      LegalDoc.terms => l.legalTerms,
      null => null,
    };
    final usable = url != null && _isHttpsWithHost(url);

    Future<void> openExternally() async {
      final messenger = ScaffoldMessenger.of(context);
      final launcher = ref.read(externalLauncherProvider);
      final ok = await launcher.open(url!);
      if (!context.mounted) return;
      if (!ok) {
        messenger
          ..hideCurrentSnackBar()
          ..showSnackBar(SnackBar(content: Text(l.legalOpenFailed)));
      } else if (kIsWeb) {
        messenger
          ..hideCurrentSnackBar()
          ..showSnackBar(SnackBar(content: Text(l.legalOpenedInBrowser)));
      }
    }

    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.white,
        elevation: 0.5,
        title: title == null ? null : Text(title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
        actions: [
          if (usable)
            IconButton(
              tooltip: l.legalOpenInBrowser,
              icon: const Icon(Icons.open_in_browser),
              onPressed: openExternally,
            ),
        ],
      ),
      body: !usable
          ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(l.legalNotAvailable)))
          : kIsWeb
              ? Center(
                  child: TextButton.icon(
                    style: TextButton.styleFrom(foregroundColor: HomeScreen.primaryGreen),
                    onPressed: openExternally,
                    icon: const Icon(Icons.open_in_browser),
                    label: Text(l.legalOpenInBrowser),
                  ),
                )
              : ref.watch(legalWebViewBuilderProvider)(url),
    );
  }
}

/// Whether [uri] is an absolute https URL with a host (so `https:foo` and
/// `https://` are rejected).
bool _isHttpsWithHost(Uri uri) => uri.scheme == 'https' && uri.hasAuthority && uri.host.isNotEmpty;

/// What the in-app viewer may navigate to. The main frame is limited to https
/// URLs with a host; subframes may additionally use `about:blank` and
/// `about:srcdoc` (common for embedded content). Everything else (http,
/// `javascript:`, `data:`, `file:`, `intent:`, custom schemes) is blocked.
NavigationDecision legalNavigationDecision(String url, {required bool isMainFrame}) {
  final uri = Uri.tryParse(url);
  if (uri == null) return NavigationDecision.prevent;
  if (_isHttpsWithHost(uri)) return NavigationDecision.navigate;
  if (!isMainFrame && uri.scheme == 'about' && (uri.path == 'blank' || uri.path == 'srcdoc')) {
    return NavigationDecision.navigate;
  }
  return NavigationDecision.prevent;
}

/// In-app viewer: progress bar, offline/error state with retry, https only.
class LegalWebView extends StatefulWidget {
  const LegalWebView({super.key, required this.url});
  final Uri url;

  @override
  State<LegalWebView> createState() => _LegalWebViewState();
}

class _LegalWebViewState extends State<LegalWebView> {
  late final WebViewController _controller;
  int _progress = 0;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setNavigationDelegate(NavigationDelegate(
        onProgress: (p) {
          if (mounted) setState(() => _progress = p);
        },
        onPageStarted: (_) {
          if (mounted) setState(() => _failed = false);
        },
        onWebResourceError: (e) {
          if (mounted && (e.isForMainFrame ?? true)) setState(() => _failed = true);
        },
        onNavigationRequest: (req) => legalNavigationDecision(req.url, isMainFrame: req.isMainFrame),
      ))
      ..loadRequest(widget.url);
  }

  @override
  void didUpdateWidget(LegalWebView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.url != widget.url) {
      _failed = false;
      _progress = 0;
      _controller.loadRequest(widget.url);
    }
  }

  /// A fresh request rather than `reload`, which does nothing on iOS after a
  /// failed first navigation.
  void _retry() {
    if (!mounted) return;
    setState(() {
      _failed = false;
      _progress = 0;
    });
    _controller.loadRequest(widget.url);
  }

  @override
  Widget build(BuildContext context) {
    if (_failed) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Icon(Icons.cloud_off, color: Colors.grey, size: 40),
            const SizedBox(height: 12),
            Text(context.l10n.legalLoadFailed, textAlign: TextAlign.center),
            TextButton(onPressed: _retry, child: Text(context.l10n.commonRetry)),
          ]),
        ),
      );
    }
    return Column(children: [
      if (_progress < 100)
        LinearProgressIndicator(value: _progress / 100, color: HomeScreen.primaryGreen, minHeight: 2),
      Expanded(child: WebViewWidget(controller: _controller)),
    ]);
  }
}
