import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_super_app/core/layout/responsive.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/features/cards/card_routes.dart';
import 'package:mobile_super_app/features/cards/card_wallet.dart';
import 'package:mobile_super_app/features/cards/presentation/card_image.dart';
import 'package:mobile_super_app/features/home/home_screen.dart';
import 'package:mobile_super_app/features/home/widgets/fsa_header.dart';

/// The Cards tab: the user's FSA ID cards, newest first, each opening its
/// card screen. Empty, it invites the user to scan their first card.
class CardsTab extends ConsumerWidget {
  const CardsTab({super.key, required this.onOpenAccount});

  /// The header's person button (switches to the Account tab).
  final VoidCallback onOpenAccount;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final wallet = ref.watch(cardWalletProvider);
    return Scaffold(
      backgroundColor: HomeScreen.backgroundColor,
      body: LayoutBuilder(
        builder: (context, constraints) => CustomScrollView(
        slivers: [
          FsaSliverAppBar(onAccount: onOpenAccount),
          // Centered and at most Responsive.maxContentWidth wide on wide screens
          SliverPadding(
            padding: EdgeInsets.symmetric(horizontal: Responsive.centeringInset(constraints.maxWidth)),
            sliver: SliverMainAxisGroup(slivers: [
          if (wallet.isEmpty)
            const SliverFillRemaining(hasScrollBody: false, child: _EmptyWallet())
          else ...[
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 20, 8, 8),
                child: Row(
                  children: [
                    Expanded(
                      child: Semantics(
                        header: true,
                        child: Text(l.cardsHeading, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                      ),
                    ),
                    TextButton.icon(
                      style: TextButton.styleFrom(foregroundColor: HomeScreen.primaryGreen),
                      onPressed: () => context.push(CardRoutes.scan),
                      icon: const Icon(Icons.add),
                      label: Text(l.cardsAdd, style: const TextStyle(fontWeight: FontWeight.w600)),
                    ),
                  ],
                ),
              ),
            ),
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
              sliver: SliverList.separated(
                itemCount: wallet.length,
                separatorBuilder: (_, _) => const SizedBox(height: 16),
                itemBuilder: (context, i) =>
                    _CardEntry(key: ValueKey('cardEntry:${wallet[i].card.number}'), entry: wallet[i]),
              ),
            ),
          ],
            ]),
          ),
        ],
        ),
      ),
    );
  }
}

class _EmptyWallet extends StatelessWidget {
  const _EmptyWallet();

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return Padding(
      padding: const EdgeInsets.all(32),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Center(
            child: Container(
              width: 96,
              height: 96,
              decoration: BoxDecoration(
                color: HomeScreen.primaryGreen.withValues(alpha: 0.08),
                shape: BoxShape.circle,
              ),
              child: const Icon(Icons.badge_outlined, color: HomeScreen.primaryGreen, size: 48),
            ),
          ),
          const SizedBox(height: 20),
          Text(l.cardsEmpty, textAlign: TextAlign.center, style: const TextStyle(fontSize: 15)),
          const SizedBox(height: 24),
          FilledButton.icon(
            style: FilledButton.styleFrom(
              backgroundColor: HomeScreen.primaryGreen,
              minimumSize: const Size.fromHeight(52),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
            onPressed: () => context.push(CardRoutes.scan),
            icon: const Icon(Icons.qr_code_scanner),
            label: Text(l.cardsScanToAdd, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );
  }
}

/// A card in the list: its front, holder and type, and a ⋮ menu (or long
/// press) to remove it.
class _CardEntry extends ConsumerWidget {
  const _CardEntry({super.key, required this.entry});

  final WalletCard entry;

  Future<void> _remove(BuildContext context, WidgetRef ref) async {
    final l = context.l10n;
    final messenger = ScaffoldMessenger.of(context);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(l.cardsRemoveTitle),
        content: Text(l.cardsRemoveBody),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: Text(l.commonCancel)),
          TextButton(
            style: TextButton.styleFrom(foregroundColor: Colors.red.shade700),
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(l.cardsRemoveConfirm),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    await ref.read(cardWalletProvider.notifier).remove(entry.card.number);
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(l.cardsRemoved)));
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l10n;
    final locale = Localizations.localeOf(context);
    final card = entry.card;
    final label = [
      l.cardImageLabel(card.typeIn(locale), card.holderIn(locale), l.cardSideFront),
      if (entry.isLost) l.cardsReportedLost,
    ].join(', ');
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(16),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => context.push(CardRoutes.card(card.number)),
        onLongPress: () => _remove(context, ref),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 4, 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: Semantics(label: label, image: true, child: CardImage(image: card.frontImage, lost: entry.isLost)),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          card.holderIn(locale),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold),
                        ),
                        Text(
                          card.typeIn(locale),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 13, color: Colors.grey.shade700),
                        ),
                      ],
                    ),
                  ),
                  PopupMenuButton<String>(
                    tooltip: l.cardsMoreTooltip,
                    icon: const Icon(Icons.more_vert),
                    onSelected: (_) => _remove(context, ref),
                    itemBuilder: (_) => [PopupMenuItem(value: 'remove', child: Text(l.cardsRemove))],
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
