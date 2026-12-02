import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/features/home/workspace/workspace_layout.dart';

const _available = ['a', 'b', 'c', 'd', 'e'];

void main() {
  group('resolve', () {
    test('never arranged: default order, empty slot', () {
      final r = const WorkspaceLayout.initial().resolve(_available);
      expect(r.grid, _available);
      expect(r.widget, isNull);
    });

    test('a saved order is applied', () {
      const layout = WorkspaceLayout(order: ['c', 'a', 'b', 'e', 'd']);
      expect(layout.resolve(_available).grid, ['c', 'a', 'b', 'e', 'd']);
    });

    test('an app the user never arranged takes its default place', () {
      const layout = WorkspaceLayout(order: ['c', 'b', 'e', 'd']);
      // 'a' is new and first by default, so it comes first.
      expect(layout.resolve(_available).grid, ['a', 'c', 'b', 'e', 'd']);
      // 'z' is new and last by default, so it goes last.
      expect(layout.resolve([..._available, 'z']).grid, ['a', 'c', 'b', 'e', 'd', 'z']);
    });

    test('saved ids that are no longer available are skipped', () {
      const layout = WorkspaceLayout(order: ['gone', 'b', 'a']);
      expect(layout.resolve(['a', 'b']).grid, ['b', 'a']);
    });

    test("the widget's app is left out of the grid", () {
      const layout = WorkspaceLayout(order: ['a', 'b', 'c'], widgetAppId: 'b');
      final r = layout.resolve(['a', 'b', 'c']);
      expect(r.grid, ['a', 'c']);
      expect(r.widget, 'b');
    });

    test('an unavailable widget resolves to null but stays in the layout', () {
      const layout = WorkspaceLayout(order: ['a', 'b'], widgetAppId: 'gone');
      final r = layout.resolve(['a', 'b']);
      expect(r.widget, isNull);
      expect(r.grid, ['a', 'b']);
      expect(layout.widgetAppId, 'gone');
    });
  });

  group('resolve with withWidget', () {
    const layout = WorkspaceLayout(order: ['a', 'c', 'd', 'e'], widgetAppId: 'b');

    test('a widget app without a Home widget goes to the grid; the slot is empty', () {
      final r = layout.resolve(_available, withWidget: {'a'});
      expect(r.widget, isNull);
      // 'b' takes its default place.
      expect(r.grid, ['a', 'b', 'c', 'd', 'e']);
      expect(layout.widgetAppId, 'b');
    });

    test('a widget app that has a Home widget stays in the slot', () {
      final r = layout.resolve(_available, withWidget: {'a', 'b'});
      expect(r.widget, 'b');
      expect(r.grid, ['a', 'c', 'd', 'e']);
    });

    test('null means no restriction', () {
      expect(layout.resolve(_available).widget, 'b');
    });
  });

  group('moveApp', () {
    const initial = WorkspaceLayout.initial();

    test('moving forward puts the app in the target cell; the others shift back', () {
      final moved = initial.moveApp('a', onto: 'c', available: _available);
      expect(moved.resolve(_available).grid, ['b', 'c', 'a', 'd', 'e']);
    });

    test('moving backward puts the app in the target cell; the others shift on', () {
      final moved = initial.moveApp('d', onto: 'b', available: _available);
      expect(moved.resolve(_available).grid, ['a', 'd', 'b', 'c', 'e']);
    });

    test('onto itself or an unknown id changes nothing', () {
      expect(initial.moveApp('a', onto: 'a', available: _available), same(initial));
      expect(initial.moveApp('a', onto: 'zz', available: _available), same(initial));
      expect(initial.moveApp('zz', onto: 'a', available: _available), same(initial));
    });

    test('records the full resolved order and keeps the widget', () {
      const layout = WorkspaceLayout(widgetAppId: 'e');
      final moved = layout.moveApp('b', onto: 'a', available: _available);
      expect(moved.order, ['b', 'a', 'c', 'd']);
      expect(moved.widgetAppId, 'e');
    });
  });

  group('placeInWidgetSlot', () {
    test('into an empty slot: the app leaves the grid', () {
      final placed = const WorkspaceLayout.initial().placeInWidgetSlot('b', available: _available);
      expect(placed.widgetAppId, 'b');
      expect(placed.resolve(_available).grid, ['a', 'c', 'd', 'e']);
      // Home shows four: the fifth app backfills.
      expect(placed.resolve(_available).grid.take(4), ['a', 'c', 'd', 'e']);
    });

    test('into an occupied slot: the old widget takes the dragged app\'s cell', () {
      const layout = WorkspaceLayout(order: ['a', 'c', 'd', 'e'], widgetAppId: 'b');
      final swapped = layout.placeInWidgetSlot('d', available: _available);
      expect(swapped.widgetAppId, 'd');
      expect(swapped.resolve(_available).grid, ['a', 'c', 'b', 'e']);
    });

    test('an app not in the grid changes nothing', () {
      const layout = WorkspaceLayout(widgetAppId: 'b');
      expect(layout.placeInWidgetSlot('b', available: _available), same(layout));
      expect(layout.placeInWidgetSlot('zz', available: _available), same(layout));
    });
  });

  group('placeInWidgetSlot with withWidget', () {
    test('an app without a Home widget cannot enter the slot', () {
      const layout = WorkspaceLayout.initial();
      expect(layout.placeInWidgetSlot('b', available: _available, withWidget: {'a'}), same(layout));
    });

    test('an app with a Home widget can', () {
      final placed =
          const WorkspaceLayout.initial().placeInWidgetSlot('a', available: _available, withWidget: {'a'});
      expect(placed.widgetAppId, 'a');
    });
  });

  group('returnWidgetToGrid', () {
    const layout = WorkspaceLayout(order: ['a', 'c', 'd', 'e'], widgetAppId: 'b');

    test('onto a cell: the app goes there and the slot empties', () {
      final back = layout.returnWidgetToGrid(onto: 'd', available: _available);
      expect(back.widgetAppId, isNull);
      expect(back.resolve(_available).grid, ['a', 'c', 'b', 'd', 'e']);
    });

    test('without a cell: the app goes to the end', () {
      final back = layout.returnWidgetToGrid(available: _available);
      expect(back.resolve(_available).grid, ['a', 'c', 'd', 'e', 'b']);
    });

    test('an empty or unavailable slot changes nothing', () {
      const empty = WorkspaceLayout.initial();
      expect(empty.returnWidgetToGrid(onto: 'a', available: _available), same(empty));
      const gone = WorkspaceLayout(widgetAppId: 'gone');
      expect(gone.returnWidgetToGrid(onto: 'a', available: _available), same(gone));
    });
  });

  group('JSON', () {
    test('round-trips', () {
      const layout = WorkspaceLayout(order: ['b', 'a'], widgetAppId: 'c');
      expect(WorkspaceLayout.fromJson(layout.toJson()), layout);
      expect(WorkspaceLayout.fromJson(const WorkspaceLayout.initial().toJson()),
          const WorkspaceLayout.initial());
    });

    test('malformed input reads as the initial layout', () {
      for (final json in [null, 'oops', 42, ['a']]) {
        expect(WorkspaceLayout.fromJson(json), const WorkspaceLayout.initial(), reason: '$json');
      }
      expect(WorkspaceLayout.fromJson({'order': 'a', 'widget': 7}), const WorkspaceLayout.initial());
    });

    test('drops non-string and duplicate ids', () {
      final layout = WorkspaceLayout.fromJson({
        'order': ['a', 1, 'b', 'a', null],
        'widget': 'c',
      });
      expect(layout, const WorkspaceLayout(order: ['a', 'b'], widgetAppId: 'c'));
    });
  });
}
