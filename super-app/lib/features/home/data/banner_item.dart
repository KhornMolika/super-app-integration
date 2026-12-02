class BannerItem {
  final String id;
  final String title;
  final String? description;
  final String imageUrl;
  final String actionType; // 'NONE', 'MINI_APP', 'EXTERNAL_URL', 'IN_APP_ROUTE'
  final String? actionValue;
  final int displayOrder;

  const BannerItem({
    required this.id,
    required this.title,
    this.description,
    required this.imageUrl,
    required this.actionType,
    this.actionValue,
    this.displayOrder = 0,
  });

  factory BannerItem.fromJson(Map<String, dynamic> json) {
    return BannerItem(
      id: json['id'] as String? ?? '',
      title: json['title'] as String? ?? '',
      description: json['description'] as String?,
      imageUrl: json['imageUrl'] as String? ?? '',
      actionType: json['actionType'] as String? ?? 'NONE',
      actionValue: json['actionValue'] as String?,
      displayOrder: (json['displayOrder'] as num?)?.toInt() ?? 0,
    );
  }
}
