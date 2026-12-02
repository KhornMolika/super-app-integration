import 'dart:ui' show SemanticsAction;

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_super_app/features/cards/data/id_card.dart';
import 'package:mobile_super_app/features/cards/presentation/card_image.dart';
import 'package:mobile_super_app/features/cards/presentation/flip_card.dart';

import 'support/card_fakes.dart';
import 'support/l10n.dart';

Future<List<bool>> _pumpFlip(WidgetTester tester) async {
  final sides = <bool>[];
  await tester.pumpWidget(MaterialApp(
    home: Scaffold(
      body: Center(
        child: SizedBox(
          width: 300,
          height: 190,
          child: FlipCard(
            front: const ColoredBox(color: Colors.white, child: Text('FRONT')),
            back: const ColoredBox(color: Colors.white, child: Text('BACK')),
            semanticLabel: (back) => back ? 'Card, back' : 'Card, front',
            turnOverHint: 'Turn over',
            onSideChanged: sides.add,
          ),
        ),
      ),
    ),
  ));
  return sides;
}

void main() {
  testWidgets('tapping turns the card over and back', (tester) async {
    final sides = await _pumpFlip(tester);
    expect(find.text('FRONT'), findsOneWidget);
    expect(find.text('BACK'), findsNothing);
    await tester.tap(find.byType(FlipCard));
    await tester.pumpAndSettle();
    expect(find.text('BACK'), findsOneWidget);
    expect(find.text('FRONT'), findsNothing);
    await tester.tap(find.byType(FlipCard));
    await tester.pumpAndSettle();
    expect(find.text('FRONT'), findsOneWidget);
    expect(sides, [true, false]);
  });

  testWidgets('the sides swap halfway through the turn', (tester) async {
    await _pumpFlip(tester);
    await tester.tap(find.byType(FlipCard));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 150));
    expect(find.text('FRONT'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.text('BACK'), findsOneWidget);
    await tester.pumpAndSettle();
  });

  testWidgets('a second tap mid-turn turns it back', (tester) async {
    final sides = await _pumpFlip(tester);
    await tester.tap(find.byType(FlipCard));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.byType(FlipCard));
    await tester.pumpAndSettle();
    expect(find.text('FRONT'), findsOneWidget);
    expect(sides, isEmpty);
  });

  testWidgets('a sideways swipe turns it over; a small slow drag does not', (tester) async {
    await _pumpFlip(tester);
    await tester.timedDrag(find.byType(FlipCard), const Offset(-20, 0), const Duration(milliseconds: 500));
    await tester.pumpAndSettle();
    expect(find.text('FRONT'), findsOneWidget);
    await tester.fling(find.byType(FlipCard), const Offset(-200, 0), 1000);
    await tester.pumpAndSettle();
    expect(find.text('BACK'), findsOneWidget);
    await tester.fling(find.byType(FlipCard), const Offset(200, 0), 1000);
    await tester.pumpAndSettle();
    expect(find.text('FRONT'), findsOneWidget);
  });

  testWidgets('screen readers get the side and a "Turn over" tap', (tester) async {
    final handle = tester.ensureSemantics();
    await _pumpFlip(tester);
    final node = tester.getSemantics(find.byType(FlipCard));
    expect(node.label, 'Card, front');
    expect(node.getSemanticsData().hasAction(SemanticsAction.tap), isTrue);
    expect(node.hintOverrides?.onTapHint, 'Turn over');
    tester.semantics.tap(find.semantics.byLabel('Card, front'));
    await tester.pumpAndSettle();
    expect(tester.getSemantics(find.byType(FlipCard)).label, 'Card, back');
    handle.dispose();
  });

  testWidgets('dots show the side', (tester) async {
    Future<void> pumpDots(bool back) => tester.pumpWidget(
        MaterialApp(home: Scaffold(body: Center(child: CardSideDots(showingBack: back)))));
    await pumpDots(false);
    await tester.pumpAndSettle();
    expect(tester.getSize(find.byKey(const ValueKey('cardDotFront'))).width, 20);
    expect(tester.getSize(find.byKey(const ValueKey('cardDotBack'))).width, 8);
    await pumpDots(true);
    await tester.pumpAndSettle();
    expect(tester.getSize(find.byKey(const ValueKey('cardDotFront'))).width, 8);
    expect(tester.getSize(find.byKey(const ValueKey('cardDotBack'))).width, 20);
  });

  testWidgets('a card side keeps ID-card proportions; a lost card shows the ribbon', (tester) async {
    Future<void> pumpImage({required bool lost}) => tester.pumpWidget(MaterialApp(
          locale: testLocale,
          supportedLocales: l10nLocales,
          localizationsDelegates: l10nDelegates,
          home: Scaffold(
            body: Center(child: SizedBox(width: 320, child: CardImage(image: testCard.frontImage, lost: lost))),
          ),
        ));
    await pumpImage(lost: false);
    await tester.pumpAndSettle();
    final size = tester.getSize(find.byType(CardImage));
    expect(size.width / size.height, closeTo(IdCard.aspectRatio, 0.01));
    expect(find.byKey(const ValueKey('cardLostRibbon')), findsNothing);
    await pumpImage(lost: true);
    await tester.pumpAndSettle();
    expect(find.text(l10nEn.cardsReportedLost), findsOneWidget);
  });
}
