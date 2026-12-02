import 'package:dio/dio.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/update/remote_app_config.dart';

/// Public `GET /mobile/app-config` (no token).
class RemoteConfigRepository {
  RemoteConfigRepository(this._dio);
  final Dio _dio;

  Future<RemoteAppConfig> fetch() async {
    try {
      final r = await _dio.get<dynamic>('/mobile/app-config');
      if (r.data is! Map) throw const ApiException(ApiErrorKind.malformed);
      return RemoteAppConfig.fromJson(r.data);
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }
}
