import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/features/account/data/account_models.dart';
import 'package:mobile_super_app/features/auth/data/models.dart';

/// `/mobile/me*` endpoints. Uses the AUTHENTICATED Dio (bearer + refresh).
class AccountRepository {
  AccountRepository(this._dio);
  final Dio _dio;

  Future<T> _guard<T>(Future<T> Function() body) async {
    try {
      return await body();
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }

  Future<UserProfile> getProfile() => _guard(() async {
        final r = await _dio.get<dynamic>('/mobile/me');
        return UserProfile.fromJson(r.data);
      });

  Future<UserProfile> updateProfile(ProfileUpdate update) => _guard(() async {
        final r = await _dio.patch<dynamic>('/mobile/me', data: update.toJson());
        return UserProfile.fromJson(r.data);
      });

  Future<UserProfile> uploadAvatar(Uint8List bytes, {required String filename}) => _guard(() async {
        final form = FormData.fromMap({'file': MultipartFile.fromBytes(bytes, filename: filename)});
        final r = await _dio.post<dynamic>(
          '/mobile/me/avatar',
          data: form,
          options: Options(contentType: Headers.multipartFormDataContentType),
        );
        return UserProfile.fromJson(r.data);
      });

  /// The caller's own avatar bytes, or null when there is none.
  Future<Uint8List?> fetchAvatar() => _guard(() async {
        try {
          final r = await _dio.get<List<int>>(
            '/mobile/me/avatar',
            options: Options(responseType: ResponseType.bytes, headers: {Headers.acceptHeader: 'image/*'}),
          );
          final data = r.data;
          return data == null ? null : Uint8List.fromList(data);
        } on DioException catch (e) {
          if (e.response?.statusCode == 404) return null;
          rethrow;
        }
      });

  Future<void> deleteAvatar() => _guard(() async {
        await _dio.delete<dynamic>('/mobile/me/avatar');
      });

  /// The server revokes every other session and returns this device's new pair.
  Future<AuthSession> changePassword({
    required String currentPassword,
    required String newPassword,
  }) =>
      _guard(() async {
        final r = await _dio.post<dynamic>('/mobile/me/password', data: {
          'currentPassword': currentPassword,
          'newPassword': newPassword,
        });
        return AuthSession.fromJson(r.data);
      });

  /// Returns when the account will be purged (restorable by signing in until
  /// then), or null when a successful reply has no readable date: the account
  /// is deleted (and every session revoked) either way.
  Future<DateTime?> deleteAccount({required String password}) => _guard(() async {
        final r = await _dio.post<dynamic>('/mobile/me/delete', data: {
          'password': password,
        });
        final raw = r.data is Map ? r.data['purgeAfter'] : null;
        return raw is String ? DateTime.tryParse(raw) : null;
      });
}
