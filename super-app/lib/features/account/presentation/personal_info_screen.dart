import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/features/account/account_providers.dart';
import 'package:mobile_super_app/features/account/data/account_models.dart';
import 'package:mobile_super_app/features/account/data/profile_controller.dart';
import 'package:mobile_super_app/features/account/presentation/account_errors.dart';
import 'package:mobile_super_app/features/account/presentation/account_widgets.dart';
import 'package:mobile_super_app/features/account/presentation/avatar_actions.dart';
import 'package:mobile_super_app/features/account/presentation/honorific_label.dart';
import 'package:mobile_super_app/features/account/presentation/profile_card.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';
import 'package:mobile_super_app/features/auth/presentation/auth_validators.dart';
import 'package:mobile_super_app/features/auth/presentation/auth_widgets.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';

class PersonalInfoScreen extends ConsumerWidget {
  const PersonalInfoScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final state = ref.watch(profileProvider);
    // The last known profile while it reloads or after a failed reload, so the
    // form (and what was typed into it) stays; never a previous user's.
    final snapshot = currentProfile(ref);
    return AccountSubpage(
      title: l.accountPersonalInfo,
      child: switch (state) {
        _ when snapshot != null => _PersonalInfoForm(profile: snapshot.profile),
        AsyncError(:final error) => Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Text(error is ApiException ? describeAccountError(error, l) : l.accountLoadFailed,
                    textAlign: TextAlign.center),
                TextButton(onPressed: () => ref.invalidate(profileProvider), child: Text(l.commonRetry)),
              ]),
            ),
          ),
        _ => const Center(child: CircularProgressIndicator(color: HomeScreen.primaryGreen)),
      },
    );
  }
}

class _PersonalInfoForm extends ConsumerStatefulWidget {
  const _PersonalInfoForm({required this.profile});
  final UserProfile profile;

  @override
  ConsumerState<_PersonalInfoForm> createState() => _PersonalInfoFormState();
}

class _PersonalInfoFormState extends ConsumerState<_PersonalInfoForm> {
  final _formKey = GlobalKey<FormState>();
  late final _name = TextEditingController(text: widget.profile.name);
  late final _position = TextEditingController(text: widget.profile.position ?? '');
  late final _unit = TextEditingController(text: widget.profile.organizationUnit ?? '');
  late final _staffId = TextEditingController(text: widget.profile.staffId ?? '');
  late final _email = TextEditingController(text: widget.profile.email);
  late Honorific? _honorific = widget.profile.honorific;
  bool _saving = false;
  String? _error;

  static final _staffIdPattern = RegExp(r'^[A-Za-z0-9-]+$');

  @override
  void dispose() {
    for (final c in [_name, _position, _unit, _staffId, _email]) {
      c.dispose();
    }
    super.dispose();
  }

  String? Function(String?) _maxLen(int max) => (v) =>
      (v ?? '').trim().length > max ? context.l10n.validationTooLong(max) : null;

  Future<void> _save() async {
    // Never while a photo change runs: a save must not complete under its sheet.
    if (_saving || ref.read(avatarBusyProvider) || !(_formKey.currentState?.validate() ?? false)) return;
    if (!guardOnline(context, ref)) return;
    final l = context.l10n;
    // Read before the await: the user may leave this screen while it saves, and
    // `ref` throws once the widget is unmounted.
    final repo = ref.read(accountRepositoryProvider);
    final profileNotifier = ref.read(profileProvider.notifier);
    final messenger = ScaffoldMessenger.of(context);
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final updated = await repo.updateProfile(ProfileUpdate(
        name: _name.text,
        honorific: _honorific,
        position: _position.text,
        organizationUnit: _unit.text,
        staffId: _staffId.text,
      ));
      await profileNotifier.apply(updated);
      // Replace a still-showing message (e.g. "Profile photo updated.") instead of queueing behind it.
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(l.profileSaved)));
      if (mounted) context.pop();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = describeAccountError(e, l));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final validators = AuthValidators(l);
    final avatarBusy = ref.watch(avatarBusyProvider);
    return Form(
      key: _formKey,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 20, 16, 32),
        children: [
          Center(
            child: Column(children: [
              ProfileAvatar(name: widget.profile.name, size: 88),
              TextButton.icon(
                style: TextButton.styleFrom(foregroundColor: HomeScreen.primaryGreen),
                onPressed: _saving || avatarBusy
                    ? null
                    : () => showAvatarActions(context, ref, hasAvatar: widget.profile.avatarVersion != null),
                icon: const Icon(Icons.photo_camera_outlined, size: 18),
                label: Text(l.accountChangePhoto),
              ),
            ]),
          ),
          const SizedBox(height: 8),
          AuthErrorBanner(message: _error),
          DropdownButtonFormField<Honorific?>(
            initialValue: _honorific,
            decoration: InputDecoration(
              labelText: l.fieldHonorific,
              filled: true,
              fillColor: Colors.white,
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
            ),
            items: [
              DropdownMenuItem<Honorific?>(value: null, child: Text(l.fieldHonorificNone)),
              for (final h in Honorific.values)
                DropdownMenuItem<Honorific?>(value: h, child: Text(honorificLabel(l, h))),
            ],
            onChanged: _saving ? null : (h) => setState(() => _honorific = h),
          ),
          const SizedBox(height: 16),
          AuthTextField(
            controller: _name,
            label: l.fieldFullName,
            icon: Icons.person_outline,
            enabled: !_saving,
            textInputAction: TextInputAction.next,
            validator: validators.name,
          ),
          const SizedBox(height: 16),
          AuthTextField(
            controller: _position,
            label: l.accountPosition,
            icon: Icons.work_outline,
            enabled: !_saving,
            textInputAction: TextInputAction.next,
            validator: _maxLen(100),
          ),
          const SizedBox(height: 16),
          AuthTextField(
            controller: _unit,
            label: l.accountUnit,
            icon: Icons.apartment_outlined,
            enabled: !_saving,
            textInputAction: TextInputAction.next,
            validator: _maxLen(150),
          ),
          const SizedBox(height: 16),
          AuthTextField(
            controller: _staffId,
            label: l.accountStaffId,
            icon: Icons.badge_outlined,
            enabled: !_saving,
            textInputAction: TextInputAction.done,
            validator: (v) {
              final s = (v ?? '').trim();
              if (s.isEmpty) return null;
              if (s.length > 32) return l.validationTooLong(32);
              return _staffIdPattern.hasMatch(s) ? null : l.validationStaffIdInvalid;
            },
          ),
          const SizedBox(height: 16),
          AuthTextField(
            controller: _email,
            label: l.fieldEmail,
            icon: Icons.mail_outline,
            enabled: false,
            helperText: l.fieldEmailReadOnly,
          ),
          const SizedBox(height: 24),
          AuthPrimaryButton(label: l.profileSave, loading: _saving, onPressed: _save),
        ],
      ),
    );
  }
}
