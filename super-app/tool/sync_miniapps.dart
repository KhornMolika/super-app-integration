// Rewrites the Super App's mini app packages from the backend's build list
// (GET /release-assembly/build-miniapps), so pubspec.yaml and the generated
// registry always match the mini apps in that environment.
//
//   dart tool/sync_miniapps.dart <build-miniapps.json> [super-app dir]
//
// In pubspec.yaml `dependencies:`, every Git or custom-hosted package is a mini
// app and is managed here: it is replaced by the list (a deleted app is
// removed). pub.dev, sdk and path dependencies are never touched.
// Uses only dart:io / dart:convert, so it runs before `pub get`.
import 'dart:convert';
import 'dart:io';

const startMarker = '  # === SUPER APP MINI-APP PACKAGES START ===';
const endMarker = '  # === SUPER APP MINI-APP PACKAGES END ===';
const registryPath = 'lib/core/miniapp/mini_app_registry.generated.dart';

final packageName = RegExp(r'^[a-z_][a-z0-9_]{0,63}$');
final gitUrl = RegExp(
    r'^(https://[A-Za-z0-9.-]+(:\d+)?/|[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:|ssh://[A-Za-z0-9._-]+@[A-Za-z0-9.-]+(:\d+)?/)[A-Za-z0-9._~-]+(/[A-Za-z0-9._~-]+)+$');
final gitRef = RegExp(r'^[A-Za-z0-9._/-]{1,200}$');
final subPath = RegExp(r'^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*$');
final hostedUrl = RegExp(r'^https://[A-Za-z0-9.-]+(:\d+)?(/[A-Za-z0-9._~-]+)*$');
final versionConstraint = RegExp(
  r'^(any|[\^~]?\d[0-9A-Za-z.+-]*|([<>]=?\s*\d[0-9A-Za-z.+-]*\s*){1,2})$',
);
const reserved = {
  'flutter',
  'flutter_test',
  'flutter_localizations',
  'mobile_super_app',
  'fsa_superapp_miniapp_flutter_sdk',
};

Never fail(String message) {
  stderr.writeln('sync_miniapps: $message');
  exit(1);
}

String yamlValue(String v) {
  if (RegExp(r'^[A-Za-z0-9^][A-Za-z0-9._/@:~+^-]*$').hasMatch(v) && !v.endsWith(':')) return v;
  return "'${v.replaceAll("'", "''")}'";
}

String noDotDot(String v, String what) {
  if (v.split('/').contains('..')) fail('$what must not contain "..": $v');
  return v;
}

/// The pubspec lines for one package of the list (validated again here: they
/// are written into YAML).
List<String> entryLines(Map<String, dynamic> p) {
  final rawName = p['packageName'];
  if (rawName is! String || !packageName.hasMatch(rawName) || reserved.contains(rawName)) {
    fail('invalid package name "$rawName"');
  }
  final name = rawName;
  final dep = p['dependency'];
  if (dep is Map) {
    final git = dep['git'];
    final hosted = dep['hosted'];
    if (git is Map) {
      final url = git['url'];
      final ref = git['ref'];
      if (url is! String || !gitUrl.hasMatch(url)) fail('$name: unsupported Git URL');
      if (ref is! String || !gitRef.hasMatch(ref)) fail('$name: unsupported Git ref "$ref"');
      final lines = [
        '  $name:',
        '    git:',
        '      url: ${yamlValue(noDotDot(url, 'Git URL'))}',
        '      ref: ${yamlValue(noDotDot(ref, 'Git ref'))}',
      ];
      final path = git['path'];
      if (path != null && '$path'.isNotEmpty) {
        if (path is! String || !subPath.hasMatch(path)) fail('$name: invalid package path');
        lines.add('      path: ${yamlValue(noDotDot(path, 'package path'))}');
      }
      return lines;
    }
    if (hosted is Map) {
      final url = hosted['url'];
      final version = dep['version'] ?? dep['versionConstraint'];
      if (hosted['name'] != name) fail('$name: hosted name does not match');
      if (url is! String || !hostedUrl.hasMatch(url)) fail('$name: unsupported registry URL');
      if (version is! String || !versionConstraint.hasMatch(version)) {
        fail('$name: invalid version "$version"');
      }
      return [
        '  $name:',
        '    hosted:',
        '      name: $name',
        '      url: ${yamlValue(url)}',
        '    version: ${yamlValue(version)}',
      ];
    }
    fail('$name: dependency is neither git nor hosted');
  }

  final sourceType = p['sourceType'];
  if (sourceType is String && sourceType.trim().isNotEmpty) {
    final st = sourceType.trim().toUpperCase();
    if (st == 'GIT') {
      final url = p['gitUrl'];
      final ref = p['gitRef'];
      if (url is! String || !gitUrl.hasMatch(url)) fail('$name: unsupported Git URL');
      if (ref is! String || !gitRef.hasMatch(ref)) fail('$name: unsupported Git ref "$ref"');
      final lines = [
        '  $name:',
        '    git:',
        '      url: ${yamlValue(noDotDot(url, 'Git URL'))}',
        '      ref: ${yamlValue(noDotDot(ref, 'Git ref'))}',
      ];
      final path = p['subPath'];
      if (path != null && '$path'.isNotEmpty) {
        if (path is! String || !subPath.hasMatch(path)) fail('$name: invalid package path');
        lines.add('      path: ${yamlValue(noDotDot(path, 'package path'))}');
      }
      return lines;
    }
    if (st == 'HOSTED' || st == 'ARTIFACT' || st == 'NEXUS') {
      final url = p['hostedUrl'];
      final version = p['versionConstraint'] ?? p['version'];
      if (url is! String || !hostedUrl.hasMatch(url)) fail('$name: unsupported registry URL');
      if (version is! String || !versionConstraint.hasMatch(version)) {
        fail('$name: invalid version "$version"');
      }
      return [
        '  $name:',
        '    hosted:',
        '      name: $name',
        '      url: ${yamlValue(url)}',
        '    version: ${yamlValue(version)}',
      ];
    }
    fail('$name: unsupported sourceType "$sourceType"');
  }

  fail('$name has no dependency');
}

void main(List<String> args) {
  var strict = false;
  var requireNonEmpty = false;
  final requiredApps = <String>[];
  final positional = <String>[];
  for (var i = 0; i < args.length; i++) {
    final a = args[i];
    if (a == '--strict') {
      strict = true;
    } else if (a == '--require-non-empty') {
      requireNonEmpty = true;
    } else if (a == '--require-apps') {
      if (i + 1 >= args.length || args[i + 1].startsWith('-')) {
        fail('--require-apps requires a comma-separated list');
      }
      final csv = args[++i];
      requiredApps.addAll(
        csv.split(',').map((s) => s.trim()).where((s) => s.isNotEmpty),
      );
    } else if (a.startsWith('--require-apps=')) {
      final csv = a.substring('--require-apps='.length);
      requiredApps.addAll(
        csv.split(',').map((s) => s.trim()).where((s) => s.isNotEmpty),
      );
    } else if (a.startsWith('-')) {
      fail('unknown option: $a');
    } else {
      positional.add(a);
    }
  }
  if (positional.isEmpty) {
    fail(
      'usage: dart tool/sync_miniapps.dart [--strict] [--require-non-empty] '
      '[--require-apps <csv>] <build-miniapps.json> [super-app dir]',
    );
  }
  final jsonPath = positional[0];
  final dir = positional.length > 1 ? positional[1] : '.';
  final Map<String, dynamic> plan;
  try {
    final decoded = jsonDecode(File(jsonPath).readAsStringSync());
    if (decoded is! Map) fail('build list JSON must be an object');
    plan = Map<String, dynamic>.from(decoded);
  } catch (e) {
    fail('cannot read the build list $jsonPath: $e');
  }

  final rawPackages = plan['packages'];
  if (rawPackages != null && rawPackages is! List) fail('packages must be a list');
  final packages = <Map<String, dynamic>>[];
  for (final item in (rawPackages as List? ?? const [])) {
    if (item is! Map) fail('each package entry must be an object');
    packages.add(Map<String, dynamic>.from(item));
  }

  final rawSkipped = plan['skipped'];
  if (rawSkipped != null && rawSkipped is! List) fail('skipped must be a list');
  final skipped = <Map<String, dynamic>>[];
  for (final item in (rawSkipped as List? ?? const [])) {
    if (item is! Map) fail('each skipped entry must be an object');
    skipped.add(Map<String, dynamic>.from(item));
  }

  final registry = plan['registryDart'];
  if (registry is! String || !registry.startsWith('// AUTO-GENERATED')) {
    fail('the build list has no registry');
  }

  final wanted = <String, List<String>>{};
  for (final p in packages) {
    final lines = entryLines(p);
    wanted[lines.first.trim().replaceAll(':', '')] = lines;
  }

  for (final s in skipped) {
    stdout.writeln('  WARNING: ${s['appId']} not included: ${s['reason']}');
  }

  if (strict) {
    if (packages.isEmpty) {
      fail('--strict: build list has no mini app packages');
    }
    if (skipped.isNotEmpty) {
      fail('--strict: ${skipped.length} mini app(s) were skipped from the build list');
    }
    if (!registry.contains('MiniAppRegistry.registerAliases(')) {
      fail('--strict: registryDart is missing MiniAppRegistry.registerAliases(');
    }
  }

  if (requireNonEmpty && packages.isEmpty) {
    fail('--require-non-empty: build list has no mini app packages');
  }

  if (requiredApps.isNotEmpty) {
    final presentAppIds = packages.map((p) => '${p['appId'] ?? ''}'.trim()).where((s) => s.isNotEmpty).toSet();
    final presentPkgNames = packages.map((p) => '${p['packageName'] ?? ''}'.trim()).where((s) => s.isNotEmpty).toSet();
    final skippedIds = skipped.map((s) => '${s['appId'] ?? ''}'.trim()).where((s) => s.isNotEmpty).toSet();
    final skippedPkgNames = skipped.map((s) => '${s['packageName'] ?? ''}'.trim()).where((s) => s.isNotEmpty).toSet();
    for (final req in requiredApps) {
      if (skippedIds.contains(req) || skippedPkgNames.contains(req)) {
        fail('--require-apps: required mini app "$req" was skipped');
      }
      if (!presentAppIds.contains(req) && !presentPkgNames.contains(req)) {
        fail('--require-apps: required mini app "$req" is missing from packages');
      }
    }
  }

  final pubspecFile = File('$dir/pubspec.yaml');
  if (!pubspecFile.existsSync()) fail('pubspec.yaml not found at ${pubspecFile.path}');
  final text = pubspecFile.readAsStringSync();
  final eol = text.contains('\r\n') ? '\r\n' : '\n';
  final lines = text.split(RegExp(r'\r?\n'));
  final start = lines.indexWhere((l) => l.trimRight() == 'dependencies:');
  if (start < 0) fail('pubspec.yaml has no dependencies section');
  var end = lines.length;
  for (var i = start + 1; i < lines.length; i++) {
    final l = lines[i];
    if (l.isNotEmpty && !l.startsWith(' ') && !l.startsWith('#')) {
      end = i;
      break;
    }
  }

  final out = <String>[...lines.sublist(0, start + 1)];
  final removed = <String>[];
  int? insertAt;
  var lastEntryEnd = out.length;
  final entryStart = RegExp(r'^  ([A-Za-z0-9_]+):');
  for (var i = start + 1; i < end;) {
    final l = lines[i];
    if (l.trimRight() == startMarker) {
      insertAt ??= out.length;
      var foundEnd = false;
      i++;
      while (i < end) {
        if (lines[i].trimRight() == endMarker) {
          foundEnd = true;
          break;
        }
        final m = entryStart.firstMatch(lines[i]);
        if (m != null) removed.add(m.group(1)!);
        i++;
      }
      if (!foundEnd) {
        fail('pubspec.yaml has start marker without matching end marker');
      }
      i++;
      continue;
    }
    final m = entryStart.firstMatch(l);
    if (m == null) {
      out.add(l);
      i++;
      continue;
    }
    var j = i + 1;
    while (j < end && lines[j].startsWith('    ')) {
      j++;
    }
    final name = m.group(1)!;
    final body = lines.sublist(i + 1, j);
    final managed = wanted.containsKey(name) || body.any((b) => RegExp(r'^    (git|hosted):').hasMatch(b));
    if (managed) {
      insertAt ??= out.length;
      removed.add(name);
    } else {
      out.addAll(lines.sublist(i, j));
      lastEntryEnd = out.length;
    }
    i = j;
  }
  final block = [
    startMarker,
    '  # Written from the backend mini app list by tool/sync_miniapps.dart: do not edit.',
    for (final e in wanted.values) ...e,
    endMarker,
  ];
  out.insertAll(insertAt ?? lastEntryEnd, block);
  out.addAll(lines.sublist(end));

  final newText = out.join(eol);
  if (newText != text) pubspecFile.writeAsStringSync(newText);
  final registryFile = File('$dir/$registryPath');
  if (!registryFile.parent.existsSync()) {
    registryFile.parent.createSync(recursive: true);
  }
  final newRegistry = eol == '\r\n' ? registry.replaceAll(RegExp(r'\r?\n'), '\r\n') : registry;
  final registryChanged = !registryFile.existsSync() || registryFile.readAsStringSync() != newRegistry;
  if (registryChanged) registryFile.writeAsStringSync(newRegistry);

  // Post-sync verification: re-read from disk to verify all packages landed cleanly.
  final writtenPubspecLines = pubspecFile.readAsStringSync().split(RegExp(r'\r?\n'));
  final writtenStartIdx = writtenPubspecLines.indexWhere((l) => l.trimRight() == startMarker);
  final writtenEndIdx = writtenStartIdx >= 0
      ? writtenPubspecLines.indexWhere((l) => l.trimRight() == endMarker, writtenStartIdx + 1)
      : -1;
  if (writtenStartIdx < 0 || writtenEndIdx < 0) {
    fail('post-sync verification failed: managed block markers missing in ${pubspecFile.path}');
  }
  final managedBlockLines = writtenPubspecLines.sublist(writtenStartIdx + 1, writtenEndIdx);
  final writtenRegistryText = registryFile.readAsStringSync();
  if (!writtenRegistryText.startsWith('// AUTO-GENERATED')) {
    fail('post-sync verification failed: ${registryFile.path} missing // AUTO-GENERATED header');
  }
  for (final pkg in wanted.keys) {
    final inPubspec = managedBlockLines.any((l) => l.trimRight() == '  $pkg:');
    if (!inPubspec) {
      fail('post-sync verification failed: "$pkg" missing from pubspec.yaml managed block');
    }
    final importSingle = "import 'package:$pkg/$pkg.dart'";
    final importDouble = 'import "package:$pkg/$pkg.dart"';
    if (!writtenRegistryText.contains(importSingle) && !writtenRegistryText.contains(importDouble)) {
      fail('post-sync verification failed: "$pkg" import missing from $registryPath');
    }
  }

  stdout.writeln('Mini apps in this build: ${wanted.length}');
  for (final p in packages) {
    stdout.writeln('  ${p['packageName']} (${p['appId']}, ${p['status'] ?? '?'})');
  }
  final gone = removed.toSet().difference(wanted.keys.toSet());
  for (final name in gone) {
    stdout.writeln('  removed: $name (not in the list)');
  }
  stdout.writeln(newText != text || registryChanged
      ? 'pubspec.yaml / $registryPath updated'
      : 'pubspec.yaml / $registryPath already up to date');
}
