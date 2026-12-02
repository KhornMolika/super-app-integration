import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

/// Material and Cupertino pull-to-refresh, for `variant:`.
const bothPlatforms = TargetPlatformVariant({TargetPlatform.android, TargetPlatform.iOS});

/// Pulls [scrollable] (by default the screen's outermost one) down from the
/// top, far enough to start a pull-to-refresh on either platform. Pump
/// afterwards to let the refresh run.
Future<void> pullDown(WidgetTester tester, [Finder? scrollable]) =>
    tester.fling(scrollable ?? find.byType(Scrollable).first, const Offset(0, 400), 1000);
