import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/features/account/account_providers.dart';
import 'package:mobile_super_app/features/account/presentation/account_errors.dart';
import 'package:mobile_super_app/features/account/presentation/account_widgets.dart';
import 'package:mobile_super_app/features/auth/presentation/auth_validators.dart';
import 'package:mobile_super_app/features/auth/presentation/auth_widgets.dart';

class ChangePasswordScreen extends ConsumerStatefulWidget {
  const ChangePasswordScreen({super.key, this.forced = false});

  /// Shown by AppRoot after signing in with a password someone else chose:
  /// no way back, only sign-out; the new session (no flag) opens the app.
  final bool forced;

  @override
  ConsumerState<ChangePasswordScreen> createState() =>
      _ChangePasswordScreenState();
}

class _ChangePasswordScreenState extends ConsumerState<ChangePasswordScreen> {
  final _formKey = GlobalKey<FormState>();
  final _current = TextEditingController();
  final _next = TextEditingController();
  final _confirm = TextEditingController();
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    for (final c in [_current, _next, _confirm]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    if (_loading || !(_formKey.currentState?.validate() ?? false)) return;
    if (!guardOnline(context, ref)) return;
    final l = context.l10n;
    // Read everything before the await: the user may leave this screen while the
    // request runs, and `ref` throws once the widget is unmounted. By the time the
    // server answers it has already revoked the old sessions, so the new tokens
    // must be stored whether or not this screen is still around.
    final repo = ref.read(accountRepositoryProvider);
    final sessions = ref.read(sessionManagerProvider);
    final messenger = ScaffoldMessenger.of(context);
    final currentPassword = _current.text;
    final newPassword = _next.text;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final session = await repo.changePassword(
        currentPassword: currentPassword,
        newPassword: newPassword,
      );
      await sessions.replaceTokens(session);
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(l.changePasswordSuccess)));
      // Forced: AppRoot replaces this screen once the new session has no flag
      if (mounted && !widget.forced) context.pop();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = describeAccountError(e, l));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final validators = AuthValidators(l);
    final email = ref.watch(sessionManagerProvider).userEmail;
    return AccountSubpage(
      title: widget.forced
          ? l.changePasswordRequiredTitle
          : l.changePasswordTitle,
      showBack: !widget.forced,
      actions: widget.forced
          ? [
              TextButton(
                onPressed: _loading
                    ? null
                    : () => ref.read(sessionManagerProvider).signOut(),
                child: Text(l.signOut),
              ),
            ]
          : null,
      child: Form(
        key: _formKey,
        child: AutofillGroup(
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 20, 16, 32),
            children: [
              if (widget.forced) ...[
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: const Color(0xFFE8F5E9),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: const Color(0xFFA5D6A7)),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Icon(
                        Icons.lock_outline,
                        size: 20,
                        color: Color(0xFF1B6329),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          l.changePasswordRequiredBody,
                          style: const TextStyle(fontSize: 13, height: 1.4),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 16),
              ],
              AuthErrorBanner(message: _error),
              AuthTextField(
                controller: _current,
                label: l.fieldCurrentPassword,
                icon: Icons.lock_outline,
                obscure: true,
                enabled: !_loading,
                autofillHints: const [AutofillHints.password],
                textInputAction: TextInputAction.next,
                validator: validators.passwordRequired,
              ),
              const SizedBox(height: 16),
              AuthTextField(
                controller: _next,
                label: l.fieldNewPassword,
                icon: Icons.lock_reset,
                obscure: true,
                enabled: !_loading,
                autofillHints: const [AutofillHints.newPassword],
                helperText: validators.passwordHint,
                textInputAction: TextInputAction.next,
                validator: (v) => validators.newPassword(v, email: email),
              ),
              const SizedBox(height: 16),
              AuthTextField(
                controller: _confirm,
                label: l.fieldConfirmPassword,
                icon: Icons.lock_reset,
                obscure: true,
                enabled: !_loading,
                textInputAction: TextInputAction.done,
                validator: (v) =>
                    v != _next.text ? l.validationPasswordMismatch : null,
                onSubmitted: _submit,
              ),
              const SizedBox(height: 24),
              AuthPrimaryButton(
                label: l.changePasswordTitle,
                loading: _loading,
                onPressed: _submit,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
