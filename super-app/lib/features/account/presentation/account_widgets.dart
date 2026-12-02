import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/network/network_status.dart';
import 'package:mobile_super_app/features/account/data/profile_controller.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';

/// White rounded row from the account mockup.
class AccountTile extends StatelessWidget {
  const AccountTile({
    super.key,
    required this.icon,
    required this.title,
    this.onTap,
    this.trailing,
    this.destructive = false,
  });

  final IconData icon;
  final String title;
  final VoidCallback? onTap;
  final Widget? trailing;
  final bool destructive;

  @override
  Widget build(BuildContext context) {
    final color = destructive ? Colors.red.shade600 : Colors.black87;
    final leading = Icon(
      icon,
      color: destructive ? Colors.red.shade600 : Colors.grey.shade700,
      size: 22,
    );
    final label = Text(title, style: TextStyle(fontSize: 15, color: color));
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 60),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: trailing == null
                ? Row(
                    children: [
                      leading,
                      const SizedBox(width: 14),
                      Expanded(child: label),
                      if (onTap != null && !destructive)
                        Icon(Icons.chevron_right, color: Colors.grey.shade500),
                    ],
                  )
                // A custom trailing control (e.g. the language dropdown) moves
                // below the title when the row is too narrow for both, such as
                // at large text sizes.
                : OverflowBar(
                    alignment: MainAxisAlignment.spaceBetween,
                    overflowAlignment: OverflowBarAlignment.start,
                    overflowSpacing: 8,
                    children: [
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          leading,
                          const SizedBox(width: 14),
                          Flexible(child: label),
                        ],
                      ),
                      trailing!,
                    ],
                  ),
          ),
        ),
      ),
    );
  }
}

/// Scaffold for account sub-screens: white app bar over the app background.
class AccountSubpage extends StatelessWidget {
  const AccountSubpage({
    super.key,
    required this.title,
    required this.child,
    this.showBack = true,
    this.actions,
  });
  final String title;
  final Widget child;

  /// False on a screen the user may not leave (a required password change).
  final bool showBack;
  final List<Widget>? actions;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: HomeScreen.backgroundColor,
      appBar: AppBar(
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.white,
        elevation: 0.5,
        automaticallyImplyLeading: showBack,
        actions: actions,
        title: Text(
          title,
          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
        ),
      ),
      body: SafeArea(top: false, child: child),
    );
  }
}

/// Returns false (and tells the user) when offline, so writes are not sent.
bool guardOnline(BuildContext context, WidgetRef ref) {
  if (ref.read(networkStatusProvider) == NetworkState.online) return true;
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(context.l10n.offlineActionBlocked)));
  // The tap is blocked, so nothing else may test the network again and a false
  // "offline" would trap every write: reloading the profile is the probe (any
  // HTTP answer flips the state back to online). Reading the future forces the
  // fetch even when the profile's only listeners are paused (hidden screens).
  ref.invalidate(profileProvider);
  ref.read(profileProvider.future).ignore();
  return false;
}
