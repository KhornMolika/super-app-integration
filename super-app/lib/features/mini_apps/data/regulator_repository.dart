import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:mobile_super_app/core/network/api_exception.dart';
import 'package:mobile_super_app/core/prefs/app_preferences.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/regulators.dart';

/// The regulators the Mini apps tab filters by, in the backend's order (FTC
/// first). Each successful load is kept on the device, shared by all users
/// (the list is public); when a load fails, offline or otherwise, the last
/// one kept is served instead.
class RegulatorRepository {
  RegulatorRepository(this._dio, this._kv);

  static const cacheKey = 'cache.regulators';

  final Dio _dio;
  final KeyValueStore _kv;

  Future<List<Regulator>> fetchAll() async {
    try {
      final r = await _dio.get<dynamic>('/mobile/regulators');
      final items = r.data is Map ? (r.data as Map)['items'] : null;
      final regulators = _parse(items);
      try {
        await _kv.setString(cacheKey, jsonEncode([for (final r in regulators) r.toJson()]));
      } catch (_) {
        // A cache only ever helps: a storage failure must not fail a load
        // that succeeded online.
      }
      return regulators;
    } on DioException catch (e) {
      final cached = _cached();
      if (cached != null) return cached;
      throw ApiException.fromDio(e);
    }
  }

  List<Regulator>? _cached() {
    final raw = _kv.getString(cacheKey);
    if (raw == null) return null;
    try {
      final items = jsonDecode(raw);
      return items is List ? _parse(items) : null;
    } catch (_) {
      return null;
    }
  }

  static List<Regulator> _parse(Object? items) => [
        if (items is List)
          for (final item in items) ?Regulator.fromJson(item),
      ];
}
