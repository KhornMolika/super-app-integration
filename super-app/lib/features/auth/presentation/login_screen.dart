import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';
import 'package:mobile_super_app/features/auth/presentation/auth_validators.dart';
import 'package:mobile_super_app/features/auth/presentation/auth_widgets.dart';
import 'package:mobile_super_app/features/auth/presentation/register_screen.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _loading = false;
  String? _error;
  SignOutReason? _notice;
  DateTime? _purgeAfter;

  @override
  void initState() {
    super.initState();
    final session = ref.read(sessionManagerProvider);
    _notice = session.lastSignOutReason;
    _purgeAfter = session.deletionPurgeAfter;
    session.clearSignOutNotice(); // shown once
  }

  String? _noticeText(BuildContext context) {
    final l = context.l10n;
    switch (_notice) {
      case SignOutReason.expired:
        return l.loginNoticeExpired;
      case SignOutReason.accountDeleted:
        final when = _purgeAfter;
        if (when == null) return l.loginNoticeAccountDeletedNoDate;
        final locale = Localizations.localeOf(context).toLanguageTag();
        return l.loginNoticeAccountDeleted(
          DateFormat.yMMMd(locale).format(when.toLocal()),
        );
      case SignOutReason.user:
      case null:
        return null;
    }
  }

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_loading) return;
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final l = context.l10n;
    // Read before the await: the server issues the session even if this screen
    // goes away meanwhile, and `ref` throws once the widget is unmounted.
    final repo = ref.read(authRepositoryProvider);
    final manager = ref.read(sessionManagerProvider);
    setState(() {
      _loading = true;
      _error = null;
      _notice = null;
    });
    try {
      final result = await repo.login(
        email: _email.text,
        password: _password.text,
      );
      final session = result.session;
      // Unless a different user signed in while this ran: theirs is the
      // live session, and this late answer must not replace it.
      if (!manager.isSignedIn || manager.userId == session.user.id) {
        if (result.accountRestored) manager.markAccountRestored();
        // The root gate swaps to Home when the session becomes signed-in.
        await manager.signIn(session);
      }
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.describe(
          l,
          // Generic on purpose: the backend answers the same for a wrong
          // password, unknown or unverified email, disabled or locked account.
          unauthorized: l.loginFailed,
        );
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final validators = AuthValidators(l);
    return AuthScaffold(
      title: l.loginTitle,
      subtitle: l.loginSubtitle,
      child: Form(
        key: _formKey,
        child: AutofillGroup(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              AuthNoticeBanner(
                message: _error == null ? _noticeText(context) : null,
              ),
              AuthErrorBanner(message: _error),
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
                autofillHints: const [AutofillHints.password],
                enabled: !_loading,
                validator: validators.passwordRequired,
                onSubmitted: _submit,
              ),
              const SizedBox(height: 24),
              AuthPrimaryButton(
                label: l.loginButton,
                loading: _loading,
                onPressed: _submit,
              ),
              const SizedBox(height: 12),
              AuthLinkButton(
                label: l.loginNoAccount,
                onPressed: _loading
                    ? null
                    : () => Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => const RegisterScreen(),
                        ),
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
