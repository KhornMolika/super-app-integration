import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../app/providers.dart' show apiClientProvider;
import 'banner_item.dart';

final bannersProvider = FutureProvider<List<BannerItem>>((ref) async {
  final dio = ref.watch(apiClientProvider).dio;
  try {
    final response = await dio.get<dynamic>('/mobile/banners');
    final data = response.data;
    if (data is List) {
      return data
          .whereType<Map<String, dynamic>>()
          .map((j) => BannerItem.fromJson(j))
          .toList();
    }
    return const [];
  } catch (_) {
    return const [];
  }
});
