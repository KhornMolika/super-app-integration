import 'package:flutter/material.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';
import 'package:mobile_super_app/features/cards/data/id_card.dart';

/// One side of a card: the issuer's image (a bundled `assets/` path or an
/// http(s) URL) at ID-card proportions, rounded, with a red "Reported lost"
/// band when [lost]. Hidden from screen readers: callers label the card.
class CardImage extends StatelessWidget {
  const CardImage({super.key, required this.image, this.lost = false});

  final String image;
  final bool lost;

  @override
  Widget build(BuildContext context) {
    final fallback = ColoredBox(
      color: Colors.grey.shade200,
      child: const Center(child: Icon(Icons.badge_outlined, color: Colors.grey, size: 40)),
    );
    final picture = image.startsWith('assets/')
        ? Image.asset(image, fit: BoxFit.cover, errorBuilder: (_, _, _) => fallback)
        : Image.network(image, fit: BoxFit.cover, errorBuilder: (_, _, _) => fallback);
    return AspectRatio(
      aspectRatio: IdCard.aspectRatio,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(12),
        child: ExcludeSemantics(
          child: Stack(
            fit: StackFit.expand,
            children: [
              const ColoredBox(color: Colors.white),
              picture,
              if (lost)
                Align(
                  child: Container(
                    key: const ValueKey('cardLostRibbon'),
                    width: double.infinity,
                    color: const Color(0xE6C62828),
                    padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 12),
                    child: Text(
                      context.l10n.cardsReportedLost,
                      textAlign: TextAlign.center,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 15),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
