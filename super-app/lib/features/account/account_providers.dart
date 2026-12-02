import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/features/account/data/account_repository.dart';

final accountRepositoryProvider =
    Provider<AccountRepository>((ref) => AccountRepository(ref.watch(apiClientProvider).dio));

/// True while a profile-photo change runs (from its sheet to the end of the
/// upload or removal): one at a time.
class AvatarBusyNotifier extends Notifier<bool> {
  @override
  bool build() => false;

  void setBusy(bool busy) => state = busy;
}

final avatarBusyProvider = NotifierProvider<AvatarBusyNotifier, bool>(AvatarBusyNotifier.new);
