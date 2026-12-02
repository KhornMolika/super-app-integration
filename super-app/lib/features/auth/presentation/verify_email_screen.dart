import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/features/auth/presentation/auth_validators.dart';
import 'package:mobile_super_app/features/auth/presentation/auth_widgets.dart';

/// "Check your email" + manual verification. The emailed link is
/// `superapp://verify-email?token=...`; automatic deep-link handling is not
/// implemented yet, so the user pastes the link (or just the token) here.
class VerifyEmailScreen extends ConsumerStatefulWidget {
  const VerifyEmailScreen({super.key, required this.email});

  final String email;

  @override
  ConsumerState<VerifyEmailScreen> createState() => _VerifyEmailScreenState();
}

class _VerifyEmailScreenState extends ConsumerState<VerifyEmailScreen> {
  final _formKey = GlobalKey<FormState>();
  final _token = TextEditingController();
  final _password = TextEditingController();
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _token.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_loading) return;
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final l = context.l10n;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await ref.read(authRepositoryProvider).verifyEmail(
            token: AuthValidators.extractToken(_token.text),
            password: _password.text,
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l.verifySuccess)),
      );
      Navigator.of(context).popUntil((r) => r.isFirst);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.describe(
            l,
            badRequest: l.verifyFailed,
          ));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final validators = AuthValidators(l);
    return AuthScaffold(
      title: l.verifyTitle,
      subtitle: l.verifySubtitle(widget.email),
      child: Form(
        key: _formKey,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AuthErrorBanner(message: _error),
            AuthTextField(
              controller: _token,
              label: l.verifyTokenLabel,
              icon: Icons.mark_email_read_outlined,
              keyboardType: TextInputType.url,
              textInputAction: TextInputAction.next,
              enabled: !_loading,
              validator: validators.token,
            ),
            const SizedBox(height: 16),
            AuthTextField(
              controller: _password,
              label: l.verifyPasswordLabel,
              icon: Icons.lock_outline,
              obscure: true,
              textInputAction: TextInputAction.done,
              enabled: !_loading,
              helperText: l.verifyPasswordHelper,
              validator: validators.passwordRequired,
              onSubmitted: _submit,
            ),
            const SizedBox(height: 24),
            AuthPrimaryButton(
              label: l.verifyButton,
              loading: _loading,
              onPressed: _submit,
            ),
            const SizedBox(height: 12),
            AuthLinkButton(
              label: l.verifyBackToSignIn,
              onPressed: _loading
                  ? null
                  : () => Navigator.of(context).popUntil((r) => r.isFirst),
            ),
          ],
        ),
      ),
    );
  }
}
