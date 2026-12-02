import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/features/cards/card_wallet.dart';
import 'package:mobile_super_app/features/cards/data/id_card.dart';
import 'package:mobile_super_app/features/cards/platform/card_image_exporter.dart';
import 'package:mobile_super_app/features/cards/presentation/card_image.dart';
import 'package:mobile_super_app/features/cards/presentation/flip_card.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';
import 'package:mobile_super_app/features/home/widgets/filter_controls.dart';
import 'package:mobile_super_app/features/home/widgets/fsa_header.dart';

/// One card, as in the mockups: the card (tap or swipe to turn it over),
/// dots for the side showing, and Report lost / Share / Download. Share and
/// Download use the side showing.
class CardScreen extends ConsumerStatefulWidget {
  const CardScreen({super.key, required this.number});

  final String number;

  @override
  ConsumerState<CardScreen> createState() => _CardScreenState();
}

class _CardScreenState extends ConsumerState<CardScreen> {
  bool _showingBack = false;

  /// A share or save is running; both buttons wait for it.
  bool _busy = false;

  void _say(String text) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text)));

  Future<void> _reportLost(IdCard card) async {
    final l = context.l10n;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l.cardReportLostTitle),
        content: Text(l.cardReportLostBody),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: Text(l.commonCancel)),
          TextButton(
            style: TextButton.styleFrom(foregroundColor: Colors.red.shade700),
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(l.cardReportLostConfirm),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await ref.read(cardWalletProvider.notifier).reportLost(card.number);
    if (mounted) _say(l.cardMarkedLost);
  }

  static String _extension(String image) =>
      RegExp(r'\.(png|jpe?g|webp)$', caseSensitive: false).firstMatch(image)?.group(0)?.toLowerCase() ?? '.png';

  Future<void> _export(IdCard card, {required bool save}) async {
    final l = context.l10n;
    final subject = card.typeIn(Localizations.localeOf(context));
    final image = _showingBack ? card.backImage : card.frontImage;
    final fileName = '${card.number}-${_showingBack ? 'back' : 'front'}${_extension(image)}';
    final exporter = ref.read(cardImageExporterProvider);
    setState(() => _busy = true);
    try {
      if (save) {
        await exporter.saveToPhotos(image, fileName: fileName);
        if (mounted) _say(l.cardSaved);
      } else {
        await exporter.share(image, fileName: fileName, subject: subject);
      }
    } catch (e) {
      debugPrint('Card ${save ? 'save' : 'share'} failed: $e');
      if (mounted) _say(save ? l.cardSaveFailed : l.cardShareFailed);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final entry = ref.watch(cardWalletProvider).byNumber(widget.number);
    final title = entry?.card.typeIn(Localizations.localeOf(context)) ?? l.cardScreenTitle;
    return Scaffold(
      backgroundColor: HomeScreen.backgroundColor,
      appBar: AppBar(
        backgroundColor: HomeScreen.primaryGreen,
        foregroundColor: Colors.white,
        centerTitle: true,
        flexibleSpace: const FsaHeaderBackground(),
        title: Text(
          title,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontSize: 17, fontWeight: FontWeight.bold),
        ),
        actions: [
          FsaHeaderButton(icon: Icons.notifications_outlined, tooltip: l.homeNotificationsTooltip, onPressed: () {}),
          const SizedBox(width: 16),
        ],
      ),
      body: entry == null ? ListMessage(icon: Icons.badge_outlined, text: l.cardNotInWallet) : _body(entry),
    );
  }

  Widget _body(WalletCard entry) {
    final l = context.l10n;
    final locale = Localizations.localeOf(context);
    final card = entry.card;
    String label(bool back) => [
          l.cardImageLabel(card.typeIn(locale), card.holderIn(locale), back ? l.cardSideBack : l.cardSideFront),
          if (entry.isLost) l.cardsReportedLost,
        ].join(', ');
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
      children: [
        FlipCard(
          key: const ValueKey('cardFlip'),
          front: CardImage(image: card.frontImage, lost: entry.isLost),
          back: CardImage(image: card.backImage, lost: entry.isLost),
          semanticLabel: label,
          turnOverHint: l.cardTurnOver,
          onSideChanged: (back) => setState(() => _showingBack = back),
        ),
        const SizedBox(height: 12),
        CardSideDots(showingBack: _showingBack),
        const SizedBox(height: 20),
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: _ActionButton(
                  icon: Icons.badge_outlined,
                  label: entry.isLost ? l.cardLostReported : l.cardReportLost,
                  onPressed: entry.isLost ? null : () => _reportLost(card),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: _ActionButton(
                  icon: Icons.shortcut,
                  label: l.cardShare,
                  onPressed: _busy ? null : () => _export(card, save: false),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: _ActionButton(
                  icon: Icons.download_outlined,
                  label: l.cardDownload,
                  onPressed: _busy ? null : () => _export(card, save: true),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// White rounded button with an icon above its label, from the mockup.
class _ActionButton extends StatelessWidget {
  const _ActionButton({required this.icon, required this.label, required this.onPressed});

  final IconData icon;
  final String label;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    final color = onPressed == null ? Colors.grey.shade400 : Colors.grey.shade800;
    return Semantics(
      button: true,
      enabled: onPressed != null,
      child: Material(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: onPressed,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 16),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(icon, color: color, size: 22),
                const SizedBox(height: 10),
                Text(label, textAlign: TextAlign.center, style: TextStyle(fontSize: 13, color: color)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
