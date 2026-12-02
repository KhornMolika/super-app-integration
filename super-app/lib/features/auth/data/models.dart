import 'package:mobile_super_app/core/network/api_exception.dart';

String _str(Object? v) => v is String ? v : '';

DateTime? _date(Object? v) => v is String ? DateTime.tryParse(v) : null;

/// Matches the backend's EndUserHonorific values.
enum Honorific {
  mr('MR'),
  mrs('MRS'),
  miss('MISS'),
  he('HE'),
  lokChumteav('LOK_CHUMTEAV'),
  dr('DR');

  const Honorific(this.apiValue);
  final String apiValue;

  static Honorific? fromApi(Object? v) {
    for (final h in values) {
      if (h.apiValue == v) return h;
    }
    return null;
  }
}

String? _opt(Object? v) => v is String && v.trim().isNotEmpty ? v : null;

class UserProfile {
  const UserProfile({
    required this.id,
    required this.email,
    required this.name,
    this.emailVerified = false,
    this.createdAt,
    this.status = 'ACTIVE',
    this.honorific,
    this.position,
    this.organizationUnit,
    this.staffId,
    this.avatarVersion,
  });

  final String id;
  final String email;
  final String name;
  final bool emailVerified;
  final DateTime? createdAt;
  final String status;
  final Honorific? honorific;
  final String? position;
  final String? organizationUnit;
  final String? staffId;

  /// Changes when the avatar changes; null when there is none.
  final String? avatarVersion;

  /// Defensive: unknown fields ignored, optional fields default. A missing id
  /// is unusable, so that (and only that) is a [ApiErrorKind.malformed] error.
  factory UserProfile.fromJson(Object? json) {
    if (json is! Map || _str(json['id']).isEmpty) {
      throw const ApiException(ApiErrorKind.malformed);
    }
    return UserProfile(
      id: _str(json['id']),
      email: _str(json['email']),
      name: _str(json['name']),
      emailVerified: json['emailVerified'] == true,
      createdAt: _date(json['createdAt']),
      status: _opt(json['status']) ?? 'ACTIVE',
      honorific: Honorific.fromApi(json['honorific']),
      position: _opt(json['position']),
      organizationUnit: _opt(json['organizationUnit']),
      staffId: _opt(json['staffId']),
      avatarVersion: _opt(json['avatarVersion']),
    );
  }

  Map<String, Object?> toJson() => {
    'id': id,
    'email': email,
    'name': name,
    'emailVerified': emailVerified,
    'createdAt': createdAt?.toIso8601String(),
    'status': status,
    'honorific': honorific?.apiValue,
    'position': position,
    'organizationUnit': organizationUnit,
    'staffId': staffId,
    'avatarVersion': avatarVersion,
  };
}

class AuthSession {
  const AuthSession({
    required this.accessToken,
    required this.refreshToken,
    required this.accessExpiresAt,
    required this.user,
    this.mustChangePassword = false,
  });

  final String accessToken;
  final String refreshToken;
  final DateTime accessExpiresAt;
  final UserProfile user;

  /// The password was chosen by someone else (an account created by an
  /// admin): the app asks for the user's own before anything else.
  final bool mustChangePassword;

  static const _defaultTtl = Duration(minutes: 15);

  /// Parses `{access_token, refresh_token, expires_in, user}`.
  factory AuthSession.fromJson(Object? json, {DateTime? now}) {
    if (json is! Map) throw const ApiException(ApiErrorKind.malformed);
    final access = _str(json['access_token']);
    final refresh = _str(json['refresh_token']);
    if (access.isEmpty || refresh.isEmpty) {
      throw const ApiException(ApiErrorKind.malformed);
    }
    final ttl = json['expires_in'];
    final seconds = ttl is num && ttl > 0 ? ttl.toInt() : _defaultTtl.inSeconds;
    return AuthSession(
      accessToken: access,
      refreshToken: refresh,
      accessExpiresAt: (now ?? DateTime.now()).add(Duration(seconds: seconds)),
      user: UserProfile.fromJson(json['user']),
      mustChangePassword: json['must_change_password'] == true,
    );
  }
}

class LoginSuccess {
  const LoginSuccess(this.session, {this.accountRestored = false});
  final AuthSession session;

  /// This sign-in cancelled a pending account deletion.
  final bool accountRestored;

  factory LoginSuccess.fromJson(Object? json) => LoginSuccess(
    AuthSession.fromJson(json),
    accountRestored: json is Map && json['account_restored'] == true,
  );
}
