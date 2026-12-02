import 'package:flutter/material.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/features/catalog/data/mini_app.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/mini_app_category.dart';
import 'package:mobile_super_app/features/mini_apps/presentation/regulators.dart';

/// What the Mini apps tab filters by: regulator keys and service types
/// (catalog category keys). An empty set matches any value.
@immutable
class MiniAppFilter {
  const MiniAppFilter({this.regulators = const {}, this.categories = const {}});

  final Set<String> regulators;
  final Set<String> categories;

  bool get isActive => regulators.isNotEmpty || categories.isNotEmpty;

  bool matches(MiniAppSummary app) =>
      (regulators.isEmpty || regulators.contains(app.regulator)) &&
      (categories.isEmpty || categories.contains(app.category));

  /// Adds [key] to the regulators, or removes it if already there.
  MiniAppFilter toggleRegulator(String key) => MiniAppFilter(
        regulators: regulators.contains(key) ? ({...regulators}..remove(key)) : {...regulators, key},
        categories: categories,
      );
}

/// Opens the filter sheet from the mockup: a checklist of regulators and
/// service-type chips. Returns the applied filter, or null when the user
/// cancels or dismisses the sheet.
Future<MiniAppFilter?> showMiniAppFilterSheet(
  BuildContext context, {
  required MiniAppFilter initial,
  required List<Regulator> regulators,
  required List<String> categories,
}) =>
    showModalBottomSheet<MiniAppFilter>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      backgroundColor: Colors.white,
      builder: (_) => _MiniAppFilterSheet(initial: initial, regulators: regulators, categories: categories),
    );

class _MiniAppFilterSheet extends StatefulWidget {
  const _MiniAppFilterSheet({required this.initial, required this.regulators, required this.categories});

  final MiniAppFilter initial;
  final List<Regulator> regulators;
  final List<String> categories;

  @override
  State<_MiniAppFilterSheet> createState() => _MiniAppFilterSheetState();
}

class _MiniAppFilterSheetState extends State<_MiniAppFilterSheet> {
  /// Drafts, applied only by the Apply button.
  late final Set<String> _regulators = {...widget.initial.regulators};
  late final Set<String> _categories = {...widget.initial.categories};

  void _toggle(Set<String> set, String key) => setState(() {
        if (!set.remove(key)) set.add(key);
      });

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
          child: Semantics(
            header: true,
            child: Text(l.miniAppsFilterTitle, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
          ),
        ),
        const _SheetDivider(),
        Flexible(
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (widget.regulators.isNotEmpty) ...[
                  _label(l.miniAppsFilterRegulators),
                  for (final r in widget.regulators) _regulatorTile(context, r),
                ],
                if (widget.categories.isNotEmpty) ...[
                  const _SheetDivider(),
                  _label(l.miniAppsFilterServiceType),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                    child: Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [for (final c in widget.categories) _serviceChip(l, c)],
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 16),
            child: Row(
              children: [
                Expanded(
                  child: FilledButton(
                    style: _buttonStyle(const Color(0xFFE5E7EB), Colors.grey.shade700),
                    onPressed: () => Navigator.of(context).pop(),
                    child: Text(l.commonCancel, textAlign: TextAlign.center),
                  ),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: FilledButton(
                    style: _buttonStyle(HomeScreen.primaryGreen, Colors.white),
                    onPressed: () => Navigator.of(context)
                        .pop(MiniAppFilter(regulators: {..._regulators}, categories: {..._categories})),
                    child: Text(l.miniAppsFilterApply, textAlign: TextAlign.center),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _label(String text) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
        child: Semantics(
          header: true,
          child: Text(text, style: TextStyle(fontSize: 13, color: Colors.grey.shade700)),
        ),
      );

  /// Logo, name in the app language (with the English name below it, as in
  /// the mockup, when the app is not in English) and a checkbox.
  Widget _regulatorTile(BuildContext context, Regulator r) {
    final l = context.l10n;
    final english = Localizations.localeOf(context).languageCode == 'en'
        ? null
        : regulatorName(lookupAppLocalizations(const Locale('en')), r);
    return CheckboxListTile(
      key: ValueKey('filterRegulator:${r.key}'),
      value: _regulators.contains(r.key),
      onChanged: (_) => _toggle(_regulators, r.key),
      controlAffinity: ListTileControlAffinity.trailing,
      contentPadding: const EdgeInsets.symmetric(horizontal: 16),
      visualDensity: const VisualDensity(vertical: -2),
      activeColor: HomeScreen.primaryGreen,
      checkboxShape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(4)),
      side: BorderSide(color: Colors.grey.shade400, width: 1.5),
      secondary: SizedBox.square(dimension: 36, child: RegulatorLogo(r)),
      title: Text(regulatorName(l, r), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500)),
      subtitle: english == null ? null : Text(english, style: TextStyle(fontSize: 11, color: Colors.grey.shade600)),
    );
  }

  Widget _serviceChip(AppLocalizations l, String category) {
    final selected = _categories.contains(category);
    return FilterChip(
      label: Text(miniAppCategoryLabel(l, category)),
      selected: selected,
      onSelected: (_) => _toggle(_categories, category),
      showCheckmark: false,
      backgroundColor: const Color(0xFFF7F8FA),
      selectedColor: HomeScreen.primaryGreen.withValues(alpha: 0.1),
      side: BorderSide(color: selected ? HomeScreen.primaryGreen : Colors.grey.shade200),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
      labelStyle: TextStyle(
        fontSize: 13,
        color: selected ? HomeScreen.primaryGreen : Colors.grey.shade700,
        fontWeight: selected ? FontWeight.w600 : FontWeight.normal,
      ),
    );
  }

  ButtonStyle _buttonStyle(Color background, Color foreground) => FilledButton.styleFrom(
        backgroundColor: background,
        foregroundColor: foreground,
        minimumSize: const Size.fromHeight(48),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
      );
}

class _SheetDivider extends StatelessWidget {
  const _SheetDivider();

  @override
  Widget build(BuildContext context) => Divider(height: 1, thickness: 1, color: Colors.grey.shade200);
}
