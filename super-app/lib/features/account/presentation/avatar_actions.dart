import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/platform/avatar_picker.dart';
import 'package:mobile_super_app/features/account/account_providers.dart';
import 'package:mobile_super_app/features/account/data/profile_controller.dart';
import 'package:mobile_super_app/features/account/presentation/account_errors.dart';
import 'package:mobile_super_app/features/account/presentation/account_widgets.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';

enum _AvatarChoice { camera, gallery, remove }

/// Take / choose / remove the profile photo (sheet from the camera badge).
Future<void> showAvatarActions(BuildContext context, WidgetRef ref, {required bool hasAvatar}) async {
  // One photo change at a time: a second tap while one runs does nothing. The
  // notifier is captured first, so the flag is cleared even if the screen goes.
  if (ref.read(avatarBusyProvider)) return;
  final busy = ref.read(avatarBusyProvider.notifier)..setBusy(true);
  try {
    final l = context.l10n;
    final choice = await showModalBottomSheet<_AvatarChoice>(
      context: context,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                leading: const Icon(Icons.photo_camera_outlined),
                title: Text(l.avatarTakePhoto),
                onTap: () => Navigator.of(ctx).pop(_AvatarChoice.camera),
              ),
              ListTile(
                leading: const Icon(Icons.photo_library_outlined),
                title: Text(l.avatarChooseGallery),
                onTap: () => Navigator.of(ctx).pop(_AvatarChoice.gallery),
              ),
              if (hasAvatar)
                ListTile(
                  leading: Icon(Icons.delete_outline, color: Colors.red.shade600),
                  title: Text(l.avatarRemove, style: TextStyle(color: Colors.red.shade600)),
                  onTap: () => Navigator.of(ctx).pop(_AvatarChoice.remove),
                ),
            ],
          ),
        ),
      ),
    );
    if (choice == null || !context.mounted || !guardOnline(context, ref)) return;
    // Everything needed below is read here, before the awaits: the user may leave
    // the screen while the photo uploads, and `ref` throws once it is unmounted.
    final messenger = ScaffoldMessenger.of(context);
    final repo = ref.read(accountRepositoryProvider);
    final picker = ref.read(avatarPickerProvider);
    final profileNotifier = ref.read(profileProvider.notifier);
    // Replaces a still-showing message instead of queueing behind it.
    void say(String text) => messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(text)));
    try {
      final UserProfile updated;
      final String done;
      if (choice == _AvatarChoice.remove) {
        await repo.deleteAvatar();
        updated = await repo.getProfile();
        done = l.avatarRemoved;
      } else {
        final PickedImage? picked;
        try {
          picked = await picker.pick(choice == _AvatarChoice.camera ? AvatarSource.camera : AvatarSource.gallery);
        } catch (_) {
          // e.g. camera / photo permission denied: say so instead of failing silently.
          say(l.errorUnknown);
          return;
        }
        if (picked == null) return;
        updated = await repo.uploadAvatar(picked.bytes, filename: picked.filename);
        done = l.avatarUpdated;
      }
      await profileNotifier.apply(updated);
      say(done);
    } on ApiException catch (e) {
      say(describeAccountError(e, l));
    }
  } finally {
    busy.setBusy(false);
  }
}
