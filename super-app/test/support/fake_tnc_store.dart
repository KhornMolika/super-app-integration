import 'package:mobile_super_app/core/storage/tnc_store.dart';

/// In-memory stand-in for [TncStore] (the real one needs the secure-storage
/// platform channel, which does not exist in widget tests).
class InMemoryTncStore extends TncStore {
  InMemoryTncStore([Set<String>? accepted]) : _accepted = accepted ?? <String>{};

  final Set<String> _accepted;

  @override
  Future<bool> hasAccepted(String appId) async => _accepted.contains(appId);

  @override
  Future<void> setAccepted(String appId) async => _accepted.add(appId);
}
