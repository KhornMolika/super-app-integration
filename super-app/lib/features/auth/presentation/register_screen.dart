import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/features/auth/presentation/auth_validators.dart';
import 'package:mobile_super_app/features/auth/presentation/auth_widgets.dart';
import 'package:mobile_super_app/features/auth/presentation/verify_email_screen.dart';

class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key});

  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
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
      final session = await ref
          .read(authRepositoryProvider)
          .register(
            email: _email.text,
            password: _password.text,
            name: _name.text,
          );
      if (!mounted) return;
      if (session != null) {
        // Verification is off on this backend: the account is ready and we are
        // signed in. The root gate swaps to Home; drop this pushed route.
        // Email verification bypassed: sign in immediately and swap to Home
        await ref.read(sessionManagerProvider).signIn(session);
        if (mounted) Navigator.of(context).popUntil((r) => r.isFirst);
        return;
      }
      // The password is deliberately NOT passed on: the user re-enters it on
      // the verify screen (the backend needs it with the emailed token).
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => VerifyEmailScreen(email: _email.text.trim()),
        ),
      );
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(
        () => _error = e.describe(l, badRequest: l.registerCheckDetails),
      );
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final validators = AuthValidators(l);
    return AuthScaffold(
      title: l.registerTitle,
      subtitle: l.registerSubtitle,
      child: Form(
        key: _formKey,
        child: AutofillGroup(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              AuthErrorBanner(message: _error),
              AuthTextField(
                controller: _name,
                label: l.fieldFullName,
                icon: Icons.person_outline,
                keyboardType: TextInputType.name,
                textInputAction: TextInputAction.next,
                autofillHints: const [AutofillHints.name],
                enabled: !_loading,
                validator: validators.name,
              ),
              const SizedBox(height: 16),
              AuthTextField(
                controller: _email,
                label: l.fieldEmail,
                icon: Icons.mail_outline,
                keyboardType: TextInputType.emailAddress,
                textInputAction: TextInputAction.next,
                autofillHints: const [AutofillHints.email],
                enabled: !_loading,
                validator: validators.email,
              ),
              const SizedBox(height: 16),
              AuthTextField(
                controller: _password,
                label: l.fieldPassword,
                icon: Icons.lock_outline,
                obscure: true,
                textInputAction: TextInputAction.done,
                autofillHints: const [AutofillHints.newPassword],
                enabled: !_loading,
                helperText: validators.passwordHint,
                validator: (v) => validators.newPassword(v, email: _email.text),
                onSubmitted: _submit,
              ),
              const SizedBox(height: 24),
              AuthPrimaryButton(
                label: l.registerButton,
                loading: _loading,
                onPressed: _submit,
              ),
              const SizedBox(height: 12),
              AuthLinkButton(
                label: l.registerHaveAccount,
                onPressed: _loading
                    ? null
                    : () => Navigator.of(context).maybePop(),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
