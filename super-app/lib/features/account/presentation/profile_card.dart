import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/features/account/data/profile_controller.dart';
import 'package:mobile_super_app/features/account/presentation/honorific_label.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';

/// Photo when there is one, otherwise the first letter of the name.
class ProfileAvatar extends ConsumerWidget {
  const ProfileAvatar({super.key, required this.name, this.size = 72});
  final String name;
  final double size;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final bytes = switch (ref.watch(avatarProvider)) {
      AsyncData(:final value) => value,
      _ => null,
    };
    final initial = name.trim().isEmpty ? '?' : name.trim().characters.first.toUpperCase();
    final fallback = Container(
      color: const Color(0xFFE3EFE5),
      alignment: Alignment.center,
      child: Text(initial,
          style: TextStyle(color: HomeScreen.primaryGreen, fontSize: size * 0.4, fontWeight: FontWeight.bold)),
    );
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: Colors.white, width: 2),
      ),
      clipBehavior: Clip.antiAlias,
      child: bytes == null
          ? fallback
          : Image.memory(bytes, fit: BoxFit.cover, gaplessPlayback: true, errorBuilder: (_, _, _) => fallback),
    );
  }
}

/// The 72 dp avatar plus the 16 dp the camera badge overhangs it / the gap to
/// the text, and the minimum touch target for the badge.
const _avatarBoxSize = 88.0;
const _badgeTapSize = 48.0;

/// Green identity card from the mockup.
class ProfileCard extends StatelessWidget {
  const ProfileCard({
    super.key,
    required this.name,
    required this.profile,
    required this.onShare,
    required this.onChangePhoto,
  });

  final String name;
  final UserProfile? profile;
  final VoidCallback? onShare;
  final VoidCallback? onChangePhoto;

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final p = profile;
    final rows = <(String, String)>[
      if (p?.position != null) (l.accountPosition, p!.position!),
      if (p?.organizationUnit != null) (l.accountUnit, p!.organizationUnit!),
      if (p?.staffId != null) (l.accountStaffId, p!.staffId!),
    ];
    return Container(
      decoration: BoxDecoration(color: HomeScreen.primaryGreen, borderRadius: BorderRadius.circular(12)),
      clipBehavior: Clip.antiAlias,
      child: Stack(
        children: [
          Positioned(
            right: -24,
            top: -8,
            bottom: -8,
            child: Opacity(
              opacity: 0.12,
              child: Image.asset('assets/images/bg-img.png', fit: BoxFit.contain,
                  errorBuilder: (_, _, _) => const SizedBox.shrink()),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // The box is larger than the avatar so the badge's 48 dp tap
                    // target (centred on the badge, which overhangs the avatar's
                    // corner) lies inside it: touches outside a Stack's bounds are
                    // never delivered, even with Clip.none. It also holds the gap
                    // to the text column.
                    SizedBox(
                      width: _avatarBoxSize,
                      height: _avatarBoxSize,
                      child: Stack(
                        children: [
                          ProfileAvatar(name: name),
                          Positioned(
                            right: 0,
                            bottom: 0,
                            width: _badgeTapSize,
                            height: _badgeTapSize,
                            // `container` keeps the badge its own screen-reader
                            // node instead of merging it into the whole card.
                            child: Semantics(
                              container: true,
                              button: true,
                              enabled: onChangePhoto != null,
                              label: l.accountChangePhoto,
                              child: InkWell(
                                customBorder: const CircleBorder(),
                                onTap: onChangePhoto,
                                child: Center(
                                  child: Container(
                                    width: 28,
                                    height: 28,
                                    decoration: BoxDecoration(
                                      color: HomeScreen.primaryGreen,
                                      shape: BoxShape.circle,
                                      border: Border.all(color: Colors.white, width: 2),
                                    ),
                                    child: const Icon(Icons.photo_camera, color: Colors.white, size: 14),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          if (p?.honorific != null)
                            Text(honorificLabel(l, p!.honorific!),
                                style: const TextStyle(color: Colors.white70, fontSize: 12)),
                          Row(
                            children: [
                              Flexible(
                                child: Text(name,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                        color: Colors.white, fontSize: 20, fontWeight: FontWeight.bold)),
                              ),
                              if (p?.emailVerified ?? false) ...[
                                const SizedBox(width: 6),
                                Icon(Icons.verified, color: Colors.greenAccent.shade400, size: 18,
                                    semanticLabel: l.accountVerified),
                              ],
                            ],
                          ),
                          const SizedBox(height: 6),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: 0.15),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Container(
                                  width: 6,
                                  height: 6,
                                  decoration: BoxDecoration(
                                      color: Colors.greenAccent.shade400, shape: BoxShape.circle),
                                ),
                                const SizedBox(width: 5),
                                Flexible(
                                  child: Text(l.accountStatusActive,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(color: Colors.white, fontSize: 11)),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    Material(
                      color: Colors.white.withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(8),
                      child: IconButton(
                        tooltip: l.accountShare,
                        visualDensity: VisualDensity.compact,
                        color: Colors.white,
                        disabledColor: Colors.white.withValues(alpha: 0.5),
                        onPressed: onShare,
                        icon: const Icon(Icons.share_outlined, size: 18),
                      ),
                    ),
                  ],
                ),
                if (rows.isNotEmpty) ...[
                  const SizedBox(height: 14),
                  Divider(color: Colors.white.withValues(alpha: 0.25), height: 1),
                  const SizedBox(height: 10),
                  for (final (label, value) in rows)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 4),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          SizedBox(
                            width: 110,
                            child: Text(l.labelWithColon(label),
                                style: const TextStyle(color: Colors.white70, fontSize: 13)),
                          ),
                          Expanded(
                            child: Text(value, style: const TextStyle(color: Colors.white, fontSize: 13)),
                          ),
                        ],
                      ),
                    ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
