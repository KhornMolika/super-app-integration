import 'dart:ui_web' as ui_web;
import 'package:flutter/widgets.dart';
import 'package:web/web.dart' as web;

final Set<String> _registeredViews = {};

Widget buildPlatformIFrame({
  required String viewId,
  required String url,
  dynamic permissions,
  // Unused on web: the browser sandbox has no native bridge
  String? miniAppId,
  String? miniAppName,
  Future<String> Function()? getMiniAppToken,
}) {
  if (!_registeredViews.contains(viewId)) {
    final Set<String> allowFeatures = {};
    if (permissions is List) {
      for (final p in permissions) {
        final code = (p is String ? p : (p is Map ? (p['type'] ?? p['name'] ?? p['code'] ?? '') : '')).toString().toUpperCase();
        if (code.contains('CAMERA')) allowFeatures.add('camera');
        if (code.contains('MICROPHONE') || code.contains('MIC') || code.contains('AUDIO')) allowFeatures.add('microphone');
        if (code.contains('LOCATION') || code.contains('GEO') || code.contains('GPS')) allowFeatures.add('geolocation');
        if (code.contains('MOTION') || code.contains('SENSOR')) {
          allowFeatures.add('accelerometer');
          allowFeatures.add('gyroscope');
        }
        if (code.contains('PAYMENT') || code.contains('PAY')) allowFeatures.add('payment');
        if (code.contains('CLIPBOARD')) allowFeatures.add('clipboard-read; clipboard-write');
      }
    }

    final String dynamicAllow = allowFeatures.isEmpty ? 'autoplay' : allowFeatures.join('; ');

    ui_web.platformViewRegistry.registerViewFactory(viewId, (int id) {
      final iframe = web.document.createElement('iframe') as web.HTMLIFrameElement;
      iframe.src = url;
      iframe.style.border = 'none';
      iframe.style.width = '100%';
      iframe.style.height = '100%';
      iframe.allow = dynamicAllow;
      return iframe;
    });
    _registeredViews.add(viewId);
  }

  return HtmlElementView(viewType: viewId);
}
