import 'package:flutter/widgets.dart';

import 'miniapp_iframe_stub.dart'
    if (dart.library.js_interop) 'miniapp_iframe_web.dart' as platform_impl;

Widget createMiniAppIFrame({
  required String viewId,
  required String url,
  dynamic permissions,
  String? miniAppId,
  String? miniAppName,
  Future<String> Function()? getMiniAppToken,
}) {
  return platform_impl.buildPlatformIFrame(
    viewId: viewId,
    url: url,
    permissions: permissions,
    miniAppId: miniAppId,
    miniAppName: miniAppName,
    getMiniAppToken: getMiniAppToken,
  );
}
