import 'dart:async';

import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/storage/token_store.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';

enum SessionStatus { unknown, signedIn, signedOut }

/// Why the last session ended, so the login screen can explain it.
enum SignOutReason { user, expired, accountDeleted }

/// What the native-SDK bridge needs from the session.
abstract class SessionProvider {
  /// Id of the signed-in user, or null when signed out.
  String? get userId;

  /// An access token valid for at least [SessionManager.refreshLeeway],
  /// refreshing first if necessary. Null when signed out / refresh rejected.
  Future<String?> freshAccessToken();
}

/// The network calls the session needs; implemented by AuthRepository.
abstract class SessionRemote {
  Future<AuthSession> refresh(String refreshToken);
  Future<void> logout(String refreshToken);
}

/// Owns the current session (in memory + [TokenStore]) and is the single place
/// where refresh-token rotation happens. All refreshes are single-flight.
class SessionManager implements SessionProvider {
  SessionManager({
    required this._store,
    required this._remote,
    DateTime Function()? clock,
  }) : _clock = clock ?? DateTime.now;

  /// Refresh proactively when the access token expires within this window.
  static const refreshLeeway = Duration(seconds: 60);

  final TokenStore _store;
  final SessionRemote _remote;
  final DateTime Function() _clock;

  final _changes = StreamController<SessionStatus>.broadcast();
  final _cleared = StreamController<String>.broadcast();
  final _passwordChange = StreamController<bool>.broadcast();
  StoredSession? _session;
  SessionStatus _status = SessionStatus.unknown;
  Future<bool>? _refreshing;
  SignOutReason? _lastSignOutReason;
  DateTime? _deletionPurgeAfter;

  // Every TokenStore access goes through this one-slot chain, so a `clear` can
  // never overtake a pending `write`. `_generation` changes on every
  // sign-in / clear; a queued write from an older generation is dropped when
  // its turn comes, so it cannot resurrect a signed-out session.
  Future<void> _storeTail = Future<void>.value();
  int _generation = 0;

  /// True when the last attempt to persist the session failed; the session is
  /// then memory-only (the store entry was cleared so a restart signs out).
  bool persistFailed = false;

  Future<T> _serial<T>(Future<T> Function() op) {
    final result = _storeTail.then((_) => op());
    _storeTail = result.then<void>((_) {}, onError: (Object _) {});
    return result;
  }

  bool get isSignedIn => _session != null;

  SignOutReason? get lastSignOutReason => _lastSignOutReason;

  /// Set with [SignOutReason.accountDeleted]: when the account will be purged.
  DateTime? get deletionPurgeAfter => _deletionPurgeAfter;

  bool _accountRestored = false;

  /// Set right before signIn when the server reported account_restored.
  void markAccountRestored() => _accountRestored = true;

  /// Home reads this once to welcome the user back.
  bool consumeAccountRestored() {
    final v = _accountRestored;
    _accountRestored = false;
    return v;
  }

  /// The login screen calls this once it has shown the notice.
  void clearSignOutNotice() {
    _lastSignOutReason = null;
    _deletionPurgeAfter = null;
  }

  SessionStatus get status => _status;
  Stream<SessionStatus> get changes => _changes.stream;

  /// Emits the id of every user whose session just ended (sign-out, rejection).
  Stream<String> get clearedUserIds => _cleared.stream;
  String? get accessToken => _session?.accessToken;
  String get userEmail => _session?.email ?? '';
  String get userName => _session?.name ?? '';

  /// Signed in with a password someone else chose: only changing it is allowed.
  bool get mustChangePassword => _session?.mustChangePassword ?? false;

  /// Emits [mustChangePassword] whenever the session changes.
  Stream<bool> get mustChangePasswordChanges => _passwordChange.stream;

  void _announcePasswordFlag() {
    if (!_passwordChange.isClosed) _passwordChange.add(mustChangePassword);
  }

  @override
  String? get userId => _session?.userId;

  void _setStatus(SessionStatus s) {
    if (_status == s) return;
    _status = s;
    _changes.add(s);
  }

  /// Loads a persisted session (call once at start-up).
  Future<void> restore() async {
    final gen = _generation;
    StoredSession? loaded;
    try {
      loaded = await _serial(_store.read);
    } catch (_) {
      loaded = null;
    }
    if (gen != _generation) return; // signed in/out while reading
    _session = loaded;
    _announcePasswordFlag();
    _setStatus(
      _session == null ? SessionStatus.signedOut : SessionStatus.signedIn,
    );
  }

  Future<void> signIn(AuthSession s) async {
    clearSignOutNotice();
    final gen = ++_generation;
    _session = _fromAuth(s);
    _announcePasswordFlag();
    await _persist();
    // A sign-out / newer sign-in during the persist wins.
    if (gen == _generation) _setStatus(SessionStatus.signedIn);
  }

  /// Clears local state first (UI reacts immediately), then revokes the
  /// refresh token server-side on a best-effort basis.
  Future<void> signOut({
    SignOutReason reason = SignOutReason.user,
    DateTime? purgeAfter,
  }) async {
    final refresh = _session?.refreshToken;
    await _clearLocal(reason, purgeAfter: purgeAfter);
    if (refresh != null) {
      try {
        await _remote.logout(refresh);
      } catch (_) {
        // Already signed out locally; the token expires/rotates on its own.
      }
    }
  }

  Future<void> _clearLocal(SignOutReason reason, {DateTime? purgeAfter}) async {
    final endedUserId = _session?.userId;
    _generation++;
    _session = null;
    _announcePasswordFlag();
    persistFailed = false;
    _accountRestored =
        false; // a welcome-back notice belongs to the session it was set for
    _lastSignOutReason = reason;
    _deletionPurgeAfter = purgeAfter;
    _setStatus(SessionStatus.signedOut);
    if (endedUserId != null) _cleared.add(endedUserId);
    try {
      await _serial(_store.clear);
    } catch (_) {
      // Nothing more we can do; memory state is already cleared.
    }
  }

  StoredSession _fromAuth(AuthSession s) => StoredSession(
    accessToken: s.accessToken,
    refreshToken: s.refreshToken,
    accessExpiresAt: s.accessExpiresAt,
    userId: s.user.id,
    email: s.user.email,
    name: s.user.name,
    mustChangePassword: s.mustChangePassword,
  );

  Future<void> _persist() async {
    final snapshot = _session;
    final gen = _generation;
    if (snapshot == null) return;
    await _serial(() async {
      if (gen != _generation) return; // signed out / replaced meanwhile
      try {
        await _store.write(snapshot);
        persistFailed = false;
      } catch (_) {
        // Keep working in memory, but make sure the store does not keep a
        // refresh token that may already have been rotated away: drop it so
        // the next launch starts signed out instead of replaying it.
        persistFailed = true;
        try {
          await _store.clear();
        } catch (_) {}
      }
    });
  }

  @override
  Future<String?> freshAccessToken() async {
    final s = _session;
    if (s == null) return null;
    if (s.accessExpiresAt.difference(_clock()) > refreshLeeway) {
      return s.accessToken;
    }
    final ok = await refresh();
    return ok ? _session?.accessToken : null;
  }

  /// Called by the HTTP layer after a 401 for a request that carried
  /// [staleAccessToken]. Returns true if a newer token is now available.
  Future<bool> recoverFromUnauthorized(String? staleAccessToken) {
    final s = _session;
    if (s == null) return Future.value(false);
    // Someone already rotated since this request was signed: just retry.
    if (staleAccessToken != null &&
        _refreshing == null &&
        s.accessToken != staleAccessToken) {
      return Future.value(true);
    }
    return refresh().then((ok) {
      if (ok) return true;
      // The refresh was discarded because the same user's tokens were replaced
      // meanwhile (replaceTokens): retry with the fresh token. Never with the
      // token of someone who signed in since.
      final now = _session;
      return now != null &&
          now.userId == s.userId &&
          now.accessToken != staleAccessToken;
    });
  }

  /// Single-flight rotation. Concurrent callers share one network call.
  /// Returns false when the session is gone or the server rejected the refresh
  /// token (session cleared). Rethrows transient errors (network, 5xx, 429)
  /// without clearing the session.
  Future<bool> refresh() {
    final inFlight = _refreshing;
    if (inFlight != null) return inFlight;
    final f = _doRefresh().whenComplete(() => _refreshing = null);
    _refreshing = f;
    return f;
  }

  Future<bool> _doRefresh() async {
    final before = _session;
    if (before == null) return false;
    final gen = _generation;
    try {
      final fresh = await _remote.refresh(before.refreshToken);
      if (gen != _generation || _session?.refreshToken != before.refreshToken) {
        // Signed out / signed in as someone else while waiting.
        return false;
      }
      _session = _fromAuth(fresh);
      _announcePasswordFlag();
      await _persist();
      return true;
    } on ApiException catch (e) {
      if (e.isAuthRejection) {
        if (gen == _generation &&
            _session?.refreshToken == before.refreshToken) {
          await _clearLocal(SignOutReason.expired);
        }
        return false;
      }
      rethrow;
    }
  }

  /// Background refresh (start-up, resume, reconnect). Never throws: offline
  /// keeps the session; only a server rejection clears it (in [refresh]).
  Future<void> refreshIfNeeded() async {
    final s = _session;
    if (s == null) return;
    if (s.accessExpiresAt.difference(_clock()) > refreshLeeway) return;
    try {
      await refresh();
    } catch (_) {
      // Transient (network/5xx/429): try again on the next trigger.
    }
  }

  /// Swaps in a new token pair for the signed-in user (after a password change
  /// the server revoked the old family and issued this one).
  /// An in-flight refresh with the old token is discarded by [_doRefresh].
  ///
  /// Does nothing unless the current session belongs to the same user as [s]:
  /// the request that produced these tokens may have outlived the session (the
  /// user signed out, or someone else signed in, meanwhile), and a late answer
  /// must neither sign anyone back in nor overwrite another user's session. The
  /// check is synchronous, so nothing can interleave between it and [signIn]'s
  /// generation bump.
  Future<void> replaceTokens(AuthSession s) {
    if (_session?.userId != s.user.id) return Future<void>.value();
    return signIn(s);
  }

  Future<void> dispose() async {
    await _changes.close();
    await _cleared.close();
    await _passwordChange.close();
  }
}
