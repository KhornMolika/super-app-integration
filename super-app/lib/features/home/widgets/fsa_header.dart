import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/features/account/data/profile_controller.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';
import 'package:mobile_super_app/features/home/widgets/mock_token_switch.dart';

/// The green FSA header (logo, name, tagline) with the notifications and
/// account buttons, shared by the Home, Mini apps and Cards tabs. Debug builds
/// also carry the mock mini app token switch.
class FsaSliverAppBar extends StatelessWidget {
  const FsaSliverAppBar({super.key, required this.onAccount, this.showMockTokenSwitch});

  /// The person button (switches to the Account tab).
  final VoidCallback onAccount;

  /// Whether to show the [MockTokenSwitch]; `null` shows it in debug builds only.
  final bool? showMockTokenSwitch;

  /// The logo plus its gap: the least width the title needs to lay out.
  static const _titleMinWidth = 48.0;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final showSwitch = showMockTokenSwitch ?? kDebugMode;
    return SliverAppBar(
      backgroundColor: HomeScreen.primaryGreen,
      pinned: true,
      expandedHeight: 50.0,
      automaticallyImplyLeading: false,
      flexibleSpace: const FlexibleSpaceBar(background: FsaHeaderBackground()),
      // On a very narrow screen the action buttons (plus the debug token switch) can leave the title almost no
      // room: drop the logo block then instead of overflowing.
      title: LayoutBuilder(
        builder: (context, box) {
          if (box.maxWidth < _titleMinWidth) return const SizedBox.shrink();
          return Row(
            children: [
              CircleAvatar(
                backgroundColor: Colors.transparent,
                radius: 18,
                child: ClipOval(
                  child: Image.asset(
                    'assets/images/logo-round.png',
                    width: 36,
                    height: 36,
                    fit: BoxFit.cover,
                    errorBuilder: (context, error, stackTrace) =>
                        const Icon(Icons.shield, color: HomeScreen.primaryGreen, size: 20),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              const Flexible(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      'FSA SUPERAPP',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 16),
                    ),
                    Text(
                      'One app, Many service',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: Colors.white70, fontSize: 12),
                    ),
                  ],
                ),
              ),
            ],
          );
        },
      ),
      actions: [
        if (showSwitch) ...[const MockTokenSwitch(), const SizedBox(width: 8)],
        FsaHeaderButton(icon: Icons.notifications_outlined, tooltip: l.homeNotificationsTooltip, onPressed: () {}),
        const SizedBox(width: 8),
        _HeaderAccountButton(tooltip: l.homeAccountTooltip, onPressed: onAccount),
        const SizedBox(width: 16),
      ],
    );
  }
}

/// The header's patterned green background.
class FsaHeaderBackground extends StatelessWidget {
  const FsaHeaderBackground({super.key});

  @override
  Widget build(BuildContext context) {
    return Image.asset(
      'assets/images/header-bar.png',
      fit: BoxFit.cover,
      errorBuilder: (context, error, stackTrace) => const ColoredBox(color: HomeScreen.primaryGreen),
    );
  }
}

/// Rounded-square translucent button from the mockups' green headers.
class FsaHeaderButton extends StatelessWidget {
  const FsaHeaderButton({super.key, required this.icon, required this.tooltip, required this.onPressed});

  final IconData icon;
  final String tooltip;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      tooltip: tooltip,
      onPressed: onPressed,
      icon: Icon(icon, color: Colors.white, size: 22),
      style: IconButton.styleFrom(
        backgroundColor: Colors.white.withValues(alpha: 0.15),
        fixedSize: const Size(40, 40),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      ),
    );
  }
}

class _HeaderAccountButton extends ConsumerWidget {
  const _HeaderAccountButton({required this.tooltip, required this.onPressed});

  final String tooltip;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final bytes = ref.watch(avatarProvider).value;
    if (bytes == null || bytes.isEmpty) {
      return FsaHeaderButton(
        icon: Icons.person_outline,
        tooltip: tooltip,
        onPressed: onPressed,
      );
    }
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onPressed,
        borderRadius: BorderRadius.circular(10),
        child: Container(
          width: 40,
          height: 40,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: Colors.white.withValues(alpha: 0.45), width: 1.5),
          ),
          clipBehavior: Clip.antiAlias,
          child: Image.memory(
            bytes,
            width: 40,
            height: 40,
            fit: BoxFit.cover,
            gaplessPlayback: true,
            errorBuilder: (_, _, _) => const Icon(Icons.person_outline, color: Colors.white, size: 22),
          ),
        ),
      ),
    );
  }
}
