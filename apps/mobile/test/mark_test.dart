import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:zerodue/ui/theme.dart';
import 'package:zerodue/ui/zerodue_mark.dart';

double _luminance(Color c) => c.computeLuminance();
double _contrast(Color a, Color b) {
  final hi = _luminance(a) > _luminance(b) ? a : b;
  final lo = identical(hi, a) ? b : a;
  return (_luminance(hi) + 0.05) / (_luminance(lo) + 0.05);
}

void main() {
  group('visibleSpan', () {
    test('draws in, holds, then wipes away from the start', () {
      expect(visibleSpan(0, 0, 0.45, 0.8), (start: 0.0, end: 0.0));
      final half = visibleSpan(0.225, 0, 0.45, 0.8);
      expect(half.start, 0.0);
      expect(
          half.end, closeTo(0.5, 1e-9)); // ease-in-out is half way at half time
      expect(visibleSpan(0.6, 0, 0.45, 0.8), (start: 0.0, end: 1.0));
      final wiping = visibleSpan(0.9, 0, 0.45, 0.8);
      expect(wiping.end, 1.0);
      expect(wiping.start, closeTo(0.5, 1e-9));
      expect(visibleSpan(1, 0, 0.45, 0.8), (start: 1.0, end: 1.0));
    });

    test('a later part starts later', () {
      expect(visibleSpan(0.3, 0.43, 0.63, 0.84).end, 0.0);
      expect(visibleSpan(0.3, 0.35, 0.55, 0.82).end, 0.0);
      expect(visibleSpan(0.45, 0.35, 0.55, 0.82).end, greaterThan(0.0));
    });
  });

  group('the mark', () {
    testWidgets(
        'moves, and stands still when the phone is set to reduce motion',
        (tester) async {
      await tester.pumpWidget(const MaterialApp(
          home: Scaffold(body: Center(child: ZeroDueMark()))));
      expect(find.bySemanticsLabel('ZeroDue'), findsOneWidget);
      final before = tester.binding.hasScheduledFrame;
      await tester.pump(const Duration(milliseconds: 500));
      expect(before || tester.binding.hasScheduledFrame, isTrue);
      // taking it off the screen stops the animation, so the test can finish
      await tester.pumpWidget(const SizedBox());

      await tester.pumpWidget(MaterialApp(
        home: MediaQuery(
          data: const MediaQueryData(disableAnimations: true),
          child: const Scaffold(body: Center(child: ZeroDueMark())),
        ),
      ));
      await tester.pump();
      expect(tester.binding.hasScheduledFrame, isFalse);
    });

    testWidgets('loading shows the mark with a line of words', (tester) async {
      await tester.pumpWidget(const MaterialApp(
          home: Scaffold(body: ZeroDueLoading(label: 'Opening ZeroDue…'))));
      expect(find.text('Opening ZeroDue…'), findsOneWidget);
      expect(find.byType(ZeroDueMark), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    });
  });

  group('the theme', () {
    test('uses the bundled fonts and the brand colours in light and dark', () {
      final light = buildTheme(Brightness.light);
      final dark = buildTheme(Brightness.dark);
      expect(light.colorScheme.primary, Brand.green);
      expect(dark.colorScheme.primary, Brand.greenOnDark);
      expect(light.scaffoldBackgroundColor, Brand.paper);
      expect(dark.scaffoldBackgroundColor, Brand.darkPaper);
      expect(light.textTheme.bodyMedium?.fontFamily, 'SchibstedGrotesk');
      expect(light.textTheme.headlineSmall?.fontFamily, 'Newsreader');
      expect(light.textTheme.titleLarge?.fontFamily, 'Newsreader');
    });

    test('keeps the text readable: at least 4.5 to 1 where it matters', () {
      for (final b in [Brightness.light, Brightness.dark]) {
        final s = buildTheme(b).colorScheme;
        expect(_contrast(s.onSurface, s.surface), greaterThan(4.5),
            reason: '$b text');
        expect(_contrast(s.onPrimary, s.primary), greaterThan(4.5),
            reason: '$b button');
        expect(_contrast(s.onSurfaceVariant, s.surface), greaterThan(4.5),
            reason: '$b muted');
        expect(_contrast(s.error, s.surface), greaterThan(4.5),
            reason: '$b error');
        expect(_contrast(s.onSecondary, s.secondary), greaterThan(4.5),
            reason: '$b accent');
      }
    });
  });
}
