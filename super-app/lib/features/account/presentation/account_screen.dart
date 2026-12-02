import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:mobile_super_app/core/layout/responsive.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/l10n/locale_controller.dart';
import 'package:mobile_super_app/core/platform/app_version.dart';
import 'package:mobile_super_app/core/platform/share_service.dart';
import 'package:mobile_super_app/core/widgets/refreshable_scroll_view.dart';
import 'package:mobile_super_app/features/account/account_providers.dart';
import 'package:mobile_super_app/features/account/account_routes.dart';
import 'package:mobile_super_app/features/account/data/profile_controller.dart';
import 'package:mobile_super_app/features/account/presentation/account_widgets.dart';
import 'package:mobile_super_app/features/account/presentation/avatar_actions.dart';
import 'package:mobile_super_app/features/account/presentation/honorific_label.dart';
import 'package:mobile_super_app/features/account/presentation/profile_card.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';

String buildProfileShareText(UserProfile p, AppLocalizations l) {
  final title = p.honorific == null ? p.name : '${honorificLabel(l, p.honorific!)} ${p.name}';
  return [
    title,
    if (p.position != null) p.position!,
    if (p.organizationUnit != null) p.organizationUnit!,
    if (p.staffId != null) l.shareStaffIdLine(p.staffId!),
    if (p.email.isNotEmpty) p.email,
  ].join('\n');
}

/// The Account (គណនី) tab: identity card + settings rows, per the mockup.
class AccountScreen extends ConsumerWidget {
  const AccountScreen({super.key});

  Future<void> _confirmSignOut(BuildContext context, WidgetRef ref) async {
    final l = context.l10n;
    // Read before the dialog: this screen may be gone by the time it closes.
    final session = ref.read(sessionManagerProvider);
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l.signOutConfirmTitle),
        content: Text(l.signOutConfirmBody),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: Text(l.commonCancel)),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red.shade600),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text(l.signOut),
          ),
        ],
      ),
    );
    if (ok == true) await session.signOut();
  }

  Future<void> _share(BuildContext context, WidgetRef ref, UserProfile profile) async {
    final l = context.l10n;
    final share = ref.read(shareServiceProvider);
    try {
      await share.shareText(buildProfileShareText(profile, l));
    } catch (_) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(l.errorUnknown)));
    }
  }

  /// Pull-to-refresh: refetches the profile (the photo follows it). A failure
  /// keeps the card's details and says so; without them, the card's own
  /// "could not load" row shows.
  Future<void> _refresh(BuildContext context, WidgetRef ref) async {
    try {
      ref.invalidate(profileProvider);
      await ref.read(profileProvider.future);
    } catch (_) {
      if (!context.mounted) return;
      final kept = ref.read(profileProvider).value?.profile.id == ref.read(sessionManagerProvider).userId;
      if (kept) showRefreshFailed(context, context.l10n.accountLoadFailed);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final session = ref.watch(sessionManagerProvider);
    final profileState = ref.watch(profileProvider);
    // The last known profile while it reloads or after a failed reload (the
    // card keeps its details); never a previous user's.
    final snapshot = currentProfile(ref);
    final profile = snapshot?.profile;
    final name = profile?.name.isNotEmpty == true
        ? profile!.name
        : session.userName.isNotEmpty
            ? session.userName
            : l.homeSignedIn;
    final version = switch (ref.watch(appVersionProvider)) {
      AsyncData(:final value) => value.version,
      _ => null,
    };

    // No app bar here: without this the light status-bar icons left over from
    // the green Home header would sit on the light Account background.
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark.copyWith(statusBarColor: Colors.transparent),
      child: ColoredBox(
        color: HomeScreen.backgroundColor,
        child: SafeArea(
          bottom: false,
          child: RefreshIndicator.adaptive(
            onRefresh: () => _refresh(context, ref),
            color: HomeScreen.primaryGreen,
            child: LayoutBuilder(
              builder: (context, constraints) => ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              // Centered and at most Responsive.maxContentWidth wide on wide screens
              padding: Responsive.centeredPadding(constraints.maxWidth, const EdgeInsets.fromLTRB(16, 16, 16, 24)),
              children: [
                ProfileCard(
                  name: name,
                  profile: profile,
                  onShare: profile == null ? null : () => _share(context, ref, profile),
                  // Disabled while a photo change is already running.
                  onChangePhoto: ref.watch(avatarBusyProvider)
                      ? null
                      : () => showAvatarActions(context, ref, hasAvatar: profile?.avatarVersion != null),
                ),
                if (snapshot?.fromCache == true && snapshot?.savedAt != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Text(
                      l.lastUpdatedAt(DateFormat.MMMd(Localizations.localeOf(context).toLanguageTag())
                          .add_Hm()
                          .format(snapshot!.savedAt!.toLocal())),
                      style: const TextStyle(color: Colors.grey, fontSize: 12),
                    ),
                  ),
                if (profileState.hasError && snapshot == null)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(l.accountLoadFailed, style: const TextStyle(color: Colors.grey, fontSize: 12)),
                        ),
                        TextButton(
                          onPressed: () => ref.invalidate(profileProvider),
                          child: Text(l.commonRetry),
                        ),
                      ],
                    ),
                  ),
                const SizedBox(height: 16),
                AccountTile(
                  icon: Icons.person_outline,
                  title: l.accountPersonalInfo,
                  onTap: () => context.push(AccountRoutes.personalInfo),
                ),
                const SizedBox(height: 12),
                AccountTile(icon: Icons.translate, title: l.accountLanguage, trailing: const _LanguageDropdown()),
                const SizedBox(height: 12),
                AccountTile(
                  icon: Icons.settings_outlined,
                  title: l.accountSettings,
                  onTap: () => context.push(AccountRoutes.settings),
                ),
                const SizedBox(height: 12),
                AccountTile(
                  icon: Icons.shield_outlined,
                  title: l.accountSecurity,
                  onTap: () => context.push(AccountRoutes.security),
                ),
                const SizedBox(height: 12),
                AccountTile(
                  icon: Icons.logout,
                  title: l.signOut,
                  destructive: true,
                  onTap: () => _confirmSignOut(context, ref),
                ),
                const SizedBox(height: 32),
                if (version != null)
                  Center(
                    child: Text(l.appVersionLabel(version),
                        style: TextStyle(color: Colors.grey.shade600, fontSize: 12)),
                  ),
              ],
            ),
            ),
          ),
        ),
      ),
    );
  }
}

class _LanguageDropdown extends ConsumerWidget {
  const _LanguageDropdown();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final current = ref.watch(localeProvider);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10),
      decoration: BoxDecoration(
        border: Border.all(color: Colors.grey.shade300),
        borderRadius: BorderRadius.circular(8),
      ),
      child: DropdownButtonHideUnderline(
        child: DropdownButton<String>(
          value: current.languageCode,
          isDense: true,
          borderRadius: BorderRadius.circular(8),
          items: [
            DropdownMenuItem(value: 'km', child: Text(l.languageKhmer)),
            DropdownMenuItem(value: 'en', child: Text(l.languageEnglish)),
          ],
          onChanged: (code) {
            if (code != null) ref.read(localeProvider.notifier).setLocale(Locale(code));
          },
        ),
      ),
    );
  }
}
