import 'package:flutter/material.dart';

abstract final class AppColors {
  static const canvas = Color(0xFFF7F7F3);
  static const surface = Color(0xFFFFFFFF);
  static const ink = Color(0xFF0F242D);
  static const mutedInk = Color(0xFF5D6F76);
  static const line = Color(0xFFE3E8E5);
  static const teal = Color(0xFF0E7C73);
  static const paleTeal = Color(0xFFE2F4F0);
  static const coral = Color(0xFFFF6B4A);
  static const paleCoral = Color(0xFFFFEDE8);
  static const amber = Color(0xFFF2B94B);
  static const paleAmber = Color(0xFFFFF5DC);
  static const emerald = Color(0xFF0E9F6E);
  static const paleEmerald = Color(0xFFE6F9F1);
  static const blueGray = Color(0xFFEAF0F2);
}

abstract final class AppTheme {
  static ThemeData get light {
    final scheme = ColorScheme.fromSeed(
      seedColor: AppColors.teal,
      brightness: Brightness.light,
      surface: AppColors.surface,
    );

    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme.copyWith(
        primary: AppColors.teal,
        onPrimary: Colors.white,
        secondary: AppColors.coral,
        onSurface: AppColors.ink,
        surface: AppColors.surface,
        error: const Color(0xFFB84D42),
      ),
      scaffoldBackgroundColor: AppColors.canvas,
      textTheme: const TextTheme(
        displaySmall: TextStyle(
          fontSize: 32,
          height: 1.08,
          fontWeight: FontWeight.w700,
          color: AppColors.ink,
          letterSpacing: -0.8,
        ),
        headlineMedium: TextStyle(
          fontSize: 25,
          height: 1.15,
          fontWeight: FontWeight.w700,
          color: AppColors.ink,
          letterSpacing: -0.5,
        ),
        titleLarge: TextStyle(
          fontSize: 19,
          height: 1.22,
          fontWeight: FontWeight.w700,
          color: AppColors.ink,
        ),
        titleMedium: TextStyle(
          fontSize: 16,
          height: 1.25,
          fontWeight: FontWeight.w700,
          color: AppColors.ink,
        ),
        bodyLarge: TextStyle(fontSize: 15, height: 1.45, color: AppColors.ink),
        bodyMedium: TextStyle(
          fontSize: 14,
          height: 1.4,
          color: AppColors.mutedInk,
        ),
        labelLarge: TextStyle(
          fontSize: 14,
          fontWeight: FontWeight.w700,
          color: AppColors.ink,
        ),
      ),
      cardTheme: CardThemeData(
        color: AppColors.surface,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(22),
          side: const BorderSide(color: AppColors.line),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: AppColors.canvas,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 16,
          vertical: 14,
        ),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: BorderSide.none,
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: const BorderSide(color: AppColors.line),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: const BorderSide(color: AppColors.teal, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: const BorderSide(color: Color(0xFFB84D42)),
        ),
        hintStyle: const TextStyle(color: AppColors.mutedInk, fontSize: 14),
        labelStyle: const TextStyle(color: AppColors.mutedInk, fontSize: 13),
      ),
      navigationBarTheme: NavigationBarThemeData(
        height: 74,
        backgroundColor: AppColors.surface,
        indicatorColor: AppColors.paleTeal,
        labelTextStyle: WidgetStateProperty.resolveWith(
          (states) => TextStyle(
            fontSize: 11,
            fontWeight: states.contains(WidgetState.selected)
                ? FontWeight.w700
                : FontWeight.w500,
            color: states.contains(WidgetState.selected)
                ? AppColors.teal
                : AppColors.mutedInk,
          ),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
    );
  }
}
