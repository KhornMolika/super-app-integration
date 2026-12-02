import 'package:dio/dio.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';

class CatalogRepository {
  CatalogRepository(this._dio);
  final Dio _dio;

  Future<CatalogPage> list({
    String? query,
    int limit = 20,
    int offset = 0,
  }) async {
    final q = query?.trim();
    try {
      final r = await _dio.get<dynamic>(
        '/mobile/mini-apps',
        queryParameters: {
          if (q != null && q.isNotEmpty)
            'q': q.length > 100 ? q.substring(0, 100) : q,
          'limit': limit,
          'offset': offset,
        },
      );
      return CatalogPage.fromJson(r.data);
    } on DioException catch (e) {
      throw ApiException.fromDio(e);
    }
  }

  Future<MiniAppSummary?> getApp(String appId) async {
    try {
      final page = await list(limit: 50); // Get first 50 or so
      print("===========================================");
      print(page.items);
      print("===========================================");
      for (final app in page.items) {
        if (app.appId == appId) {
          return app;
        }
      }
      return null;
    } catch (e) {
      return null;
    }
  }
}
