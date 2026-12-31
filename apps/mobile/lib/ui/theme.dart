import 'package:flutter/material.dart';

import 'zerodue_mark.dart';

/// The ZeroDue look: warm paper and dark ink, one bottle green, a marigold accent and a vermilion for
/// "overdue". Headings use Newsreader and everything else Schibsted Grotesk; both are bundled with the
/// app (SIL Open Font Licence) and contain the ₹ sign.
ThemeData buildTheme(Brightness brightness) {
  final dark = brightness == Brightness.dark;
  final paper = dark ? Brand.darkPaper : Brand.paper;
  final card = dark ? const Color(0xFF1E1B16) : const Color(0xFFFBF8F1);
  final ink = dark ? Brand.darkInk : Brand.ink;
  final muted = dark ? const Color(0xFFA89F8E) : const Color(0xFF5E574B);
  final border = dark ? const Color(0xFF35302A) : const Color(0xFFDDD4C3);
  final primary = dark ? Brand.greenOnDark : Brand.green;

  final scheme = ColorScheme(
    brightness: brightness,
    primary: primary,
    onPrimary: dark ? const Color(0xFF0F1F18) : Brand.paper,
    primaryContainer: dark ? const Color(0xFF1F4D3C) : const Color(0xFFD3E7DC),
    onPrimaryContainer:
        dark ? const Color(0xFFD3E7DC) : const Color(0xFF102A21),
    secondary: dark ? const Color(0xFFF0B33A) : Brand.marigold,
    onSecondary: Brand.ink,
    secondaryContainer:
        dark ? const Color(0xFF4A3A12) : const Color(0xFFFBEDC8),
    onSecondaryContainer:
        dark ? const Color(0xFFFBEDC8) : const Color(0xFF6B4300),
    error: dark ? const Color(0xFFE5806E) : const Color(0xFFB83A26),
    onError: dark ? Brand.darkPaper : const Color(0xFFFBF8F1),
    errorContainer: dark ? const Color(0xFF3F130C) : const Color(0xFFF6DDD7),
    onErrorContainer: dark ? const Color(0xFFF6DDD7) : const Color(0xFF6E2418),
    surface: paper,
    onSurface: ink,
    onSurfaceVariant: muted,
    surfaceContainerLowest: paper,
    surfaceContainerLow: card,
    surfaceContainer: card,
    surfaceContainerHigh: card,
    surfaceContainerHighest:
        dark ? const Color(0xFF2A2620) : const Color(0xFFEFE8DA),
    outline: muted,
    outlineVariant: border,
  );

  final base = ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: scheme,
    scaffoldBackgroundColor: paper,
    fontFamily: 'SchibstedGrotesk',
  );
  const display = 'Newsreader';
  final text = base.textTheme.copyWith(
    headlineLarge: base.textTheme.headlineLarge?.copyWith(fontFamily: display),
    headlineMedium:
        base.textTheme.headlineMedium?.copyWith(fontFamily: display),
    headlineSmall: base.textTheme.headlineSmall
        ?.copyWith(fontFamily: display, fontWeight: FontWeight.w500),
    titleLarge: base.textTheme.titleLarge
        ?.copyWith(fontFamily: display, fontWeight: FontWeight.w500),
  );
  final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(10));

  return base.copyWith(
    textTheme: text,
    appBarTheme: AppBarTheme(
      backgroundColor: paper,
      foregroundColor: ink,
      elevation: 0,
      scrolledUnderElevation: 0,
      titleTextStyle: text.titleLarge?.copyWith(color: ink),
    ),
    cardTheme: CardThemeData(
      color: card,
      elevation: 0,
      margin: const EdgeInsets.symmetric(vertical: 6),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: border),
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: card,
      indicatorColor: scheme.primaryContainer,
      surfaceTintColor: Colors.transparent,
      labelTextStyle: WidgetStatePropertyAll(
        TextStyle(fontFamily: 'SchibstedGrotesk', fontSize: 12, color: ink),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style:
          FilledButton.styleFrom(shape: shape, minimumSize: const Size(48, 48)),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        shape: shape,
        minimumSize: const Size(48, 48),
        side: BorderSide(color: border),
      ),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: card,
      side: BorderSide(color: border),
      shape: const StadiumBorder(),
      labelStyle: TextStyle(fontFamily: 'SchibstedGrotesk', color: ink),
    ),
    inputDecorationTheme: InputDecorationTheme(
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: BorderSide(color: border),
      ),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: paper,
      surfaceTintColor: Colors.transparent,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: ink,
      contentTextStyle: TextStyle(fontFamily: 'SchibstedGrotesk', color: paper),
      behavior: SnackBarBehavior.floating,
      shape: shape,
    ),
    dividerTheme: DividerThemeData(color: border),
  );
}
