import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/app/providers.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_layout.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_layout_store.dart';

/// The signed-in user's Home workspace layout. Every change is saved right
/// away; signed out, changes stay in memory.
class WorkspaceController extends Notifier<WorkspaceLayout> {
  @override
  WorkspaceLayout build() {
    ref.watch(sessionStatusProvider); // rebuild for whoever signs in next
    final userId = ref.read(sessionManagerProvider).userId;
    if (userId == null) return const WorkspaceLayout.initial();
    try {
      return ref.read(workspaceLayoutStoreProvider).read(userId) ?? const WorkspaceLayout.initial();
    } catch (e) {
      debugPrint('Home workspace layout not loaded: $e');
      return const WorkspaceLayout.initial();
    }
  }

  Future<void> moveApp(
    String appId, {
    required String onto,
    required List<String> available,
    Set<String>? withWidget,
  }) =>
      _apply(state.moveApp(appId, onto: onto, available: available, withWidget: withWidget));

  Future<void> placeInWidgetSlot(String appId, {required List<String> available, Set<String>? withWidget}) =>
      _apply(state.placeInWidgetSlot(appId, available: available, withWidget: withWidget));

  Future<void> returnWidgetToGrid({String? onto, required List<String> available, Set<String>? withWidget}) =>
      _apply(state.returnWidgetToGrid(onto: onto, available: available, withWidget: withWidget));

  Future<void> _apply(WorkspaceLayout next) async {
    if (next == state) return;
    state = next;
    await saveLayoutConfiguration();
  }

  /// Writes the current layout for the signed-in user. A failed write is
  /// logged; the layout on screen stays.
  Future<void> saveLayoutConfiguration() async {
    final userId = ref.read(sessionManagerProvider).userId;
    if (userId == null) return;
    try {
      await ref.read(workspaceLayoutStoreProvider).write(userId, state);
    } catch (e) {
      debugPrint('Home workspace layout not saved: $e');
    }
  }
}

final workspaceControllerProvider =
    NotifierProvider<WorkspaceController, WorkspaceLayout>(WorkspaceController.new);
