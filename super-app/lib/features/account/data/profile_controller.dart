import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/cache/cache_store.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/session/session_manager.dart';
import 'package:mobile_super_app/features/account/account_providers.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';

/// Best-effort cache write. A cache only ever helps: a storage failure (quota,
/// full disk) must not fail an operation that succeeded online. Skipped when
/// [uid] is no longer the signed-in user: signing out wipes their cache, so a
/// response that lands afterwards must not write it back.
Future<void> _writeCache(
  CacheStore cache,
  SessionManager session,
  String uid,
  String key,
  Object? data,
) async {
  if (session.userId != uid) return;
  try {
    await cache.write(uid, key, data);
  } catch (_) {
    // Ignored on purpose, see above.
  }
}

class ProfileSnapshot {
  const ProfileSnapshot(this.profile, {this.fromCache = false, this.savedAt});
  final UserProfile profile;

  /// Served from the offline cache; [savedAt] says how old it is.
  final bool fromCache;
  final DateTime? savedAt;
}

/// The signed-in user's profile with an offline fallback. Rebuilt whenever the
/// session status changes, so a new user never sees the previous one's data.
class ProfileController extends AsyncNotifier<ProfileSnapshot> {
  static const cacheKey = 'profile';

  @override
  Future<ProfileSnapshot> build() async {
    final status = ref.watch(sessionStatusProvider);
    if (status != SessionStatus.signedIn) {
      throw const ApiException(ApiErrorKind.unauthorized);
    }
    final session = ref.read(sessionManagerProvider);
    final uid = session.userId;
    final cache = ref.read(cacheStoreProvider);
    try {
      final profile = await ref.read(accountRepositoryProvider).getProfile();
      if (uid != null) await _writeCache(cache, session, uid, cacheKey, profile.toJson());
      return ProfileSnapshot(profile);
    } on ApiException catch (e) {
      if (uid == null || !e.isConnectivityFailure) rethrow;
      final cached = cache.read(uid, cacheKey);
      if (cached == null) rethrow;
      return ProfileSnapshot(
        UserProfile.fromJson(cached.data),
        fromCache: true,
        savedAt: cached.savedAt,
      );
    }
  }

  /// After a successful write the server returns the new profile: show and cache it.
  /// Ignored when that user is no longer the signed-in one (they signed out, or
  /// someone else signed in, while the request was running).
  Future<void> apply(UserProfile profile) async {
    final session = ref.read(sessionManagerProvider);
    final uid = session.userId;
    if (uid == null || uid != profile.id) return;
    // State first and synchronously: the server already saved the change, and a
    // sign-out landing during the cache write must not be overwritten by it.
    final loadInFlight = state.isLoading;
    state = AsyncData(ProfileSnapshot(profile));
    // An older load still running would overwrite this with what it fetched
    // before the save: reload instead (setting the state makes it not loading,
    // hence the check before).
    if (loadInFlight) ref.invalidateSelf();
    await _writeCache(ref.read(cacheStoreProvider), session, uid, cacheKey, profile.toJson());
  }
}

final profileProvider = AsyncNotifierProvider<ProfileController, ProfileSnapshot>(
  ProfileController.new,
  retry: (_, _) => null,
);

/// [snap] only when it belongs to the signed-in user. Riverpod keeps a
/// provider's previous value while it reloads or fails after a dependency
/// change, so during (or after a failed) load for a new user,
/// `profileProvider.value` can still hold the previous user's profile.
ProfileSnapshot? _ofSignedInUser(ProfileSnapshot? snap, SessionManager session) =>
    snap != null && snap.profile.id == session.userId ? snap : null;

/// Watches the signed-in user's profile snapshot: the last known one while it
/// reloads or after a failed reload, null while there is none for this user.
ProfileSnapshot? currentProfile(WidgetRef ref) =>
    _ofSignedInUser(ref.watch(profileProvider).value, ref.watch(sessionManagerProvider));

/// Avatar bytes for the current profile version, cached per user (base64 in
/// CacheStore: works on web, wiped on sign-out). Null when there is no photo.
final avatarProvider = FutureProvider.autoDispose<Uint8List?>(
  (ref) async {
    final snap = await ref.watch(profileProvider.future);
    final version = snap.profile.avatarVersion;
    if (version == null) return null;
    final uid = snap.profile.id;
    final cache = ref.read(cacheStoreProvider);
    final session = ref.read(sessionManagerProvider);
    final cached = cache.read(uid, 'avatar');
    if (cached != null && cached.data is Map && (cached.data as Map)['version'] == version) {
      final b64 = (cached.data as Map)['b64'];
      if (b64 is String) return base64Decode(b64);
    }
    final bytes = await ref.read(accountRepositoryProvider).fetchAvatar();
    if (bytes != null) {
      await _writeCache(cache, session, uid, 'avatar', {'version': version, 'b64': base64Encode(bytes)});
    }
    return bytes;
  },
  retry: (_, _) => null,
);
