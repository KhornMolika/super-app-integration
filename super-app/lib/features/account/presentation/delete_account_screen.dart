import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';
import 'package:mobile_super_app/features/account/account_providers.dart';
import 'package:mobile_super_app/features/account/presentation/account_errors.dart';
import 'package:mobile_super_app/features/account/presentation/account_widgets.dart';
import 'package:mobile_super_app/features/auth/presentation/auth_validators.dart';
import 'package:mobile_super_app/features/auth/presentation/auth_widgets.dart';

class DeleteAccountScreen extends ConsumerStatefulWidget {
  const DeleteAccountScreen({super.key});

  @override
  ConsumerState<DeleteAccountScreen> createState() => _DeleteAccountScreenState();
}

class _DeleteAccountScreenState extends ConsumerState<DeleteAccountScreen> {
  final _formKey = GlobalKey<FormState>();
  final _password = TextEditingController();
  bool _understood = false;
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_loading || !(_formKey.currentState?.validate() ?? false)) return;
    if (!guardOnline(context, ref)) return;
    final l = context.l10n;
    // Read everything before the first await: the user may leave this screen while
    // the dialog is open or the request runs, and `ref` throws once the widget is
    // unmounted. By the time the server answers it has already revoked every
    // session, so signing out locally must not depend on this screen being alive.
    final repo = ref.read(accountRepositoryProvider);
    final sessions = ref.read(sessionManagerProvider);
    final router = GoRouter.of(context);
    final password = _password.text;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l.deleteAccountDialogTitle),
        content: Text(l.deleteAccountDialogBody),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: Text(l.commonCancel)),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red.shade600),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text(l.deleteAccountConfirm),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final purgeAfter = await repo.deleteAccount(password: password);
      // The local sign-out happens synchronously inside signOut; only the
      // best-effort logout request is slow. Leave the account screens as soon
      // as the session is gone instead of keeping them above Login until that
      // request finishes.
      final signedOut = sessions.signOut(reason: SignOutReason.accountDeleted, purgeAfter: purgeAfter);
      router.go('/'); // drop the account screens; the root gate shows Login
      await signedOut;
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = describeAccountError(e, l));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    Widget point(IconData icon, String text) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(icon, size: 20, color: Colors.grey.shade700),
            const SizedBox(width: 10),
            Expanded(child: Text(text, style: const TextStyle(fontSize: 14, height: 1.4))),
          ]),
        );
    return AccountSubpage(
      title: l.deleteAccountTitle,
      child: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 20, 16, 32),
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Icon(Icons.warning_amber_rounded, color: Colors.red.shade600),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(l.deleteAccountHeading,
                        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
                  ),
                ]),
                const SizedBox(height: 8),
                point(Icons.logout, l.deleteAccountPointSignOut),
                point(Icons.restore, l.deleteAccountPointGrace),
                point(Icons.delete_forever_outlined, l.deleteAccountPointPermanent),
              ]),
            ),
            const SizedBox(height: 12),
            CheckboxListTile(
              value: _understood,
              onChanged: _loading ? null : (v) => setState(() => _understood = v ?? false),
              title: Text(l.deleteAccountUnderstand),
              controlAffinity: ListTileControlAffinity.leading,
              contentPadding: EdgeInsets.zero,
              activeColor: Colors.red.shade600,
            ),
            AuthErrorBanner(message: _error),
            AuthTextField(
              controller: _password,
              label: l.fieldPassword,
              icon: Icons.lock_outline,
              obscure: true,
              enabled: !_loading,
              validator: AuthValidators(l).passwordRequired,
            ),
            const SizedBox(height: 24),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: Colors.red.shade600,
                  foregroundColor: Colors.white,
                  disabledBackgroundColor: Colors.red.shade200,
                  disabledForegroundColor: Colors.white,
                  minimumSize: const Size.fromHeight(50),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  elevation: 0,
                ),
                onPressed: (!_understood || _loading) ? null : _submit,
                child: _loading
                    ? const SizedBox(
                        width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5, color: Colors.white))
                    : Text(l.deleteAccountButton, style: const TextStyle(fontWeight: FontWeight.bold)),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
