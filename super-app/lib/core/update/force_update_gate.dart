import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/core/update/force_update_screen.dart';
import 'package:mobile_super_app/core/update/remote_config_controller.dart';
import 'package:mobile_super_app/core/update/update_policy.dart';

/// App-wide force-update gate, mounted once in MaterialApp.router(builder: ...).
/// While the installed build is below the server's minVersion it REPLACES the
/// whole navigator, so no pushed route, dialog or deep link can sit on top of it.
/// Also starts the remote-config fetch, so it runs even when the cached config
/// already blocks at cold start.
class ForceUpdateGate extends ConsumerStatefulWidget {
  const ForceUpdateGate({super.key, required this.child});
  final Widget child;

  @override
  ConsumerState<ForceUpdateGate> createState() => _ForceUpdateGateState();
}

class _ForceUpdateGateState extends ConsumerState<ForceUpdateGate> {
  @override
  void initState() {
    super.initState();
    unawaited(ref.read(remoteConfigProvider.notifier).refresh());
  }

  @override
  Widget build(BuildContext context) {
    if (ref.watch(updateRequirementProvider) == UpdateRequirement.required) {
      return const ForceUpdateScreen();
    }
    return widget.child;
  }
}
