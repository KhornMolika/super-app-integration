import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/core/cache/cache_store.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_layout.dart';

/// Ids of the apps the user hid from the Mini apps tab. Saved per user in the
/// cache store, which is wiped when their session ends.
class MiniAppLayoutController extends Notifier<Set<String>> {
  static const cacheKey = 'mini_apps.hidden';

  @override
  Set<String> build() {
    ref.watch(sessionStatusProvider); // rebuild for whoever signs in next
    final userId = ref.read(sessionManagerProvider).userId;
    if (userId == null) return const <String>{};
    final data = ref.read(cacheStoreProvider).read(userId, cacheKey)?.data;
    return data is List ? data.whereType<String>().toSet() : const <String>{};
  }

  Future<void> save(Set<String> hidden) async {
    state = Set.unmodifiable(hidden);
    final userId = ref.read(sessionManagerProvider).userId;
    if (userId == null) return;
    await ref.read(cacheStoreProvider).write(userId, cacheKey, hidden.toList());
  }
}

final miniAppLayoutProvider =
    NotifierProvider<MiniAppLayoutController, Set<String>>(MiniAppLayoutController.new);

/// The user's order of the Mini apps tab (app ids), set by dragging tiles.
/// Saved per user like [MiniAppLayoutController]; empty until they first
/// rearrange. It is separate from Home's order, which arranges other apps.
class MiniAppOrderController extends Notifier<List<String>> {
  static const cacheKey = 'mini_apps.order';

  @override
  List<String> build() {
    ref.watch(sessionStatusProvider); // rebuild for whoever signs in next
    final userId = ref.read(sessionManagerProvider).userId;
    if (userId == null) return const <String>[];
    final data = ref.read(cacheStoreProvider).read(userId, cacheKey)?.data;
    return data is List ? List.unmodifiable(data.whereType<String>().toSet()) : const <String>[];
  }

  /// Moves [id] to the place of [onto]; the apps in between shift.
  /// [available] is every app id in catalog order.
  Future<void> move(String id, {required String onto, required List<String> available}) =>
      save(WorkspaceLayout(order: state).moveApp(id, onto: onto, available: available).order);

  Future<void> save(List<String> order) async {
    if (listEquals(order, state)) return;
    state = List.unmodifiable(order);
    final userId = ref.read(sessionManagerProvider).userId;
    if (userId == null) return;
    await ref.read(cacheStoreProvider).write(userId, cacheKey, state);
  }
}

final miniAppOrderProvider =
    NotifierProvider<MiniAppOrderController, List<String>>(MiniAppOrderController.new);

/// [apps] in the user's [order]; apps they never moved keep their catalog place.
List<MiniAppSummary> inUserOrder(List<MiniAppSummary> apps, List<String> order) {
  final byId = {for (final a in apps) a.appId: a};
  return [for (final id in WorkspaceLayout(order: order).resolve(byId.keys.toList()).grid) byId[id]!];
}
