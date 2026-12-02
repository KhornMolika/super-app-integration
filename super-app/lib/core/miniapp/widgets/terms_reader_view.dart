import 'package:flutter/material.dart';
import 'package:mobile_super_app/core/l10n/l10n.dart';

class TermsReaderView extends StatelessWidget {
  final String title;
  final String content;
  final String? url;

  const TermsReaderView({
    super.key,
    required this.title,
    required this.content,
    this.url,
  });

  @override
  Widget build(BuildContext context) {
    final cleanContent = content.trim().isNotEmpty
        ? content.trim()
        : '# Terms & Policies\n\nNo specific policy text was provided by the developer. Please refer to standard FSA Super App regulatory governance terms.';

    final blocks = _parseMarkdownBlocks(cleanContent);

    return Scaffold(
      backgroundColor: const Color(0xFF0F172A),
      appBar: AppBar(
        title: Text(
          title,
          style: const TextStyle(
            color: Colors.white,
            fontWeight: FontWeight.bold,
            fontSize: 16,
          ),
        ),
        backgroundColor: const Color(0xFF0F172A),
        elevation: 0,
        leading: IconButton(
          icon: const Icon(Icons.close, color: Colors.white),
          onPressed: () => Navigator.of(context).pop(),
        ),
      ),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.symmetric(
                  horizontal: 20.0,
                  vertical: 16.0,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Official Policy Header Badge
                    Container(
                      padding: const EdgeInsets.all(12),
                      margin: const EdgeInsets.only(bottom: 16),
                      decoration: BoxDecoration(
                        color: const Color(0xFF1E293B),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: const Color(0xFF334155)),
                      ),
                      child: Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.all(8),
                            decoration: BoxDecoration(
                              color: const Color(
                                0xFF10B981,
                              ).withValues(alpha: 0.15),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: const Icon(
                              Icons.verified_user_outlined,
                              size: 20,
                              color: Color(0xFF34D399),
                            ),
                          ),
                          const SizedBox(width: 12),
                          const Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'OFFICIAL REGULATORY POLICY',
                                  style: TextStyle(
                                    color: Color(0xFF34D399),
                                    fontSize: 11,
                                    fontWeight: FontWeight.bold,
                                    letterSpacing: 0.6,
                                  ),
                                ),
                                SizedBox(height: 2),
                                Text(
                                  'Reviewed under FSA Super App Security Framework',
                                  style: TextStyle(
                                    color: Color(0xFF94A3B8),
                                    fontSize: 12,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),

                    // Rendered Formatted Content Blocks
                    for (final block in blocks) _buildBlockWidget(block),

                    const SizedBox(height: 16),
                  ],
                  // child: SingleChildScrollView(
                  //   padding: const EdgeInsets.all(20.0),
                  //   child: Column(
                  //     crossAxisAlignment: CrossAxisAlignment.start,
                  //     children: [
                  //       Container(
                  //         padding: const EdgeInsets.all(16),
                  //         decoration: BoxDecoration(
                  //           color: const Color(0xFF1E293B),
                  //           borderRadius: BorderRadius.circular(16),
                  //           border: Border.all(color: const Color(0xFF334155)),
                  //         ),
                  //         child: SelectableText(
                  //           content.trim().isNotEmpty
                  //               ? content
                  //               : context.l10n.termsNoText,
                  //           style: const TextStyle(
                  //             color: Color(0xFFE2E8F0),
                  //             fontSize: 14,
                  //             height: 1.6,
                  //           ),
                ),
              ),
            ),

            // Bottom Action Bar
            Container(
              padding: const EdgeInsets.all(20.0),
              decoration: const BoxDecoration(
                color: Color(0xFF0F172A),
                border: Border(top: BorderSide(color: Color(0xFF1E293B))),
              ),
              child: SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: () => Navigator.of(context).pop(),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF10B981),
                    foregroundColor: Colors.white,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                    elevation: 0,
                  ),
                  icon: const Icon(Icons.check_circle_outline, size: 18),
                  label: const Text(
                    'I Understand',
                    style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                    // child: Text(
                    //   context.l10n.termsUnderstand,
                    //   style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildBlockWidget(_ContentBlock block) {
    switch (block.type) {
      case _BlockType.h1:
        return Padding(
          padding: const EdgeInsets.only(top: 8.0, bottom: 16.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  const Icon(
                    Icons.policy_outlined,
                    size: 22,
                    color: Color(0xFF38BDF8),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      block.text,
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.bold,
                        fontSize: 18,
                        letterSpacing: -0.3,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Container(height: 1.5, color: const Color(0xFF334155)),
            ],
          ),
        );

      case _BlockType.h2:
        return Padding(
          padding: const EdgeInsets.only(top: 14.0, bottom: 8.0),
          child: Row(
            children: [
              const Icon(
                Icons.article_outlined,
                size: 18,
                color: Color(0xFF34D399),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  block.text,
                  style: const TextStyle(
                    color: Color(0xFF34D399),
                    fontWeight: FontWeight.bold,
                    fontSize: 15,
                  ),
                ),
              ),
            ],
          ),
        );

      case _BlockType.h3:
        return Padding(
          padding: const EdgeInsets.only(top: 10.0, bottom: 6.0),
          child: Text(
            block.text,
            style: const TextStyle(
              color: Color(0xFFE2E8F0),
              fontWeight: FontWeight.bold,
              fontSize: 14,
            ),
          ),
        );

      case _BlockType.numberedClause:
        return Container(
          margin: const EdgeInsets.only(bottom: 12),
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: const Color(0xFF1E293B),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: const Color(0xFF334155)),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 26,
                height: 26,
                decoration: BoxDecoration(
                  color: const Color(0xFF38BDF8).withValues(alpha: 0.15),
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: const Color(0xFF38BDF8).withValues(alpha: 0.4),
                  ),
                ),
                alignment: Alignment.center,
                child: Text(
                  block.number ?? '•',
                  style: const TextStyle(
                    color: Color(0xFF38BDF8),
                    fontWeight: FontWeight.bold,
                    fontSize: 12,
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (block.heading != null && block.heading!.isNotEmpty) ...[
                      Text(
                        block.heading!,
                        style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.bold,
                          fontSize: 13.5,
                        ),
                      ),
                      const SizedBox(height: 3),
                    ],
                    RichText(
                      text: TextSpan(
                        children: _parseSpans(
                          block.text,
                          baseStyle: const TextStyle(
                            color: Color(0xFFCBD5E1),
                            fontSize: 13,
                            height: 1.45,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        );

      case _BlockType.bullet:
        return Padding(
          padding: const EdgeInsets.only(left: 4.0, bottom: 10.0),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                margin: const EdgeInsets.only(top: 5),
                width: 6,
                height: 6,
                decoration: const BoxDecoration(
                  color: Color(0xFF34D399),
                  shape: BoxShape.circle,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: RichText(
                  text: TextSpan(
                    children: _parseSpans(
                      block.text,
                      baseStyle: const TextStyle(
                        color: Color(0xFFCBD5E1),
                        fontSize: 13,
                        height: 1.45,
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        );

      case _BlockType.paragraph:
      default:
        return Padding(
          padding: const EdgeInsets.only(bottom: 12.0),
          child: RichText(
            text: TextSpan(
              children: _parseSpans(
                block.text,
                baseStyle: const TextStyle(
                  color: Color(0xFFCBD5E1),
                  fontSize: 13.5,
                  height: 1.5,
                ),
              ),
            ),
          ),
        );
    }
  }

  List<_ContentBlock> _parseMarkdownBlocks(String raw) {
    final List<_ContentBlock> blocks = [];
    final lines = raw.split('\n');

    for (int i = 0; i < lines.length; i++) {
      final line = lines[i].trim();
      if (line.isEmpty) continue;

      if (line.startsWith('### ')) {
        blocks.add(
          _ContentBlock(type: _BlockType.h3, text: line.substring(4).trim()),
        );
      } else if (line.startsWith('## ')) {
        blocks.add(
          _ContentBlock(type: _BlockType.h2, text: line.substring(3).trim()),
        );
      } else if (line.startsWith('# ')) {
        blocks.add(
          _ContentBlock(type: _BlockType.h1, text: line.substring(2).trim()),
        );
      } else {
        // Numbered list item: e.g. "1. **Title**: Body" or "1. Body"
        final numMatch = RegExp(r'^(\d+)[\.\)]\s+(.*)$').firstMatch(line);
        if (numMatch != null) {
          final number = numMatch.group(1);
          final rest = numMatch.group(2) ?? '';

          // Check if rest has "**Title**: Description"
          final titleMatch = RegExp(
            r'^\*\*(.*?)\*\*\s*[:\-–]\s*(.*)$',
          ).firstMatch(rest);
          if (titleMatch != null) {
            blocks.add(
              _ContentBlock(
                type: _BlockType.numberedClause,
                number: number,
                heading: titleMatch.group(1)?.trim(),
                text: titleMatch.group(2)?.trim() ?? '',
              ),
            );
          } else {
            blocks.add(
              _ContentBlock(
                type: _BlockType.numberedClause,
                number: number,
                text: rest,
              ),
            );
          }
          continue;
        }

        // Bullet item: "- ", "* ", "• "
        final bulletMatch = RegExp(r'^[-*•]\s+(.*)$').firstMatch(line);
        if (bulletMatch != null) {
          blocks.add(
            _ContentBlock(
              type: _BlockType.bullet,
              text: bulletMatch.group(1)?.trim() ?? '',
            ),
          );
          continue;
        }

        // Regular paragraph
        blocks.add(_ContentBlock(type: _BlockType.paragraph, text: line));
      }
    }

    return blocks;
  }

  List<TextSpan> _parseSpans(String text, {required TextStyle baseStyle}) {
    final List<TextSpan> spans = [];
    final pattern = RegExp(r'\*\*(.*?)\*\*');
    int lastEnd = 0;

    for (final match in pattern.allMatches(text)) {
      if (match.start > lastEnd) {
        spans.add(
          TextSpan(
            text: text.substring(lastEnd, match.start),
            style: baseStyle,
          ),
        );
      }
      spans.add(
        TextSpan(
          text: match.group(1),
          style: baseStyle.copyWith(
            color: Colors.white,
            fontWeight: FontWeight.bold,
          ),
        ),
      );
      lastEnd = match.end;
    }

    if (lastEnd < text.length) {
      spans.add(TextSpan(text: text.substring(lastEnd), style: baseStyle));
    }

    return spans;
  }
}

enum _BlockType { h1, h2, h3, numberedClause, bullet, paragraph }

class _ContentBlock {
  final _BlockType type;
  final String text;
  final String? number;
  final String? heading;

  _ContentBlock({
    required this.type,
    required this.text,
    this.number,
    this.heading,
  });
}
