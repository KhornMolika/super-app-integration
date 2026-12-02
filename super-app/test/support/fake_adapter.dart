import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';

class FakeReply {
  FakeReply(this.status, [this.body, this.headers = const {}, this.delay]) : rawBytes = null;

  /// A non-JSON body (e.g. an image).
  FakeReply.bytes(this.status, List<int> bytes, {String contentType = 'image/png'})
      : body = null,
        headers = {Headers.contentTypeHeader: contentType},
        delay = null,
        rawBytes = bytes;

  final int status;
  final Object? body;
  final Map<String, String> headers;
  final Duration? delay;
  final List<int>? rawBytes;
}

class RecordedRequest {
  RecordedRequest(this.method, this.path, this.query, this.headers, this.body);
  final String method;
  final String path;
  final Map<String, dynamic> query;
  final Map<String, dynamic> headers;
  final Object? body;
  String? get authorization => headers['Authorization'] as String?;
}

/// In-memory HttpClientAdapter driven by a handler function.
class FakeAdapter implements HttpClientAdapter {
  FakeAdapter(this.handler);

  final FutureOr<FakeReply> Function(RecordedRequest r) handler;
  final List<RecordedRequest> requests = [];

  int count(String path) => requests.where((r) => r.path == path || r.path.endsWith(path)).length;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final recPath = options.path.startsWith('http://') || options.path.startsWith('https://')
        ? Uri.parse(options.path).path
        : options.path;
    final rec = RecordedRequest(options.method, recPath,
        Map.of(options.queryParameters), Map.of(options.headers), options.data);
    requests.add(rec);
    final reply = await handler(rec);
    if (reply.delay != null) await Future<void>.delayed(reply.delay!);
    final bytes = reply.rawBytes ?? utf8.encode(reply.body == null ? '' : jsonEncode(reply.body));
    return ResponseBody.fromBytes(
      bytes,
      reply.status,
      headers: {
        if (reply.rawBytes == null) Headers.contentTypeHeader: [Headers.jsonContentType],
        for (final e in reply.headers.entries) e.key: [e.value],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

Map<String, Object?> sessionJson({
  String access = 'access-1',
  String refresh = 'refresh-1',
  int expiresIn = 900,
  String id = 'user-1',
}) =>
    {
      'access_token': access,
      'refresh_token': refresh,
      'expires_in': expiresIn,
      'user': {'id': id, 'email': 'a@b.co', 'name': 'Ann'},
    };
