#!/usr/bin/env node
// Generates the SDK capability types from the Mini App Contract
// (packages/contract/capabilities.json):
//   - packages/fsa-superapp-miniapp-web-sdk/src/capabilities.generated.ts
//   - packages/fsa-superapp-miniapp-flutter-sdk/lib/src/capabilities.generated.dart
//
//   node packages/contract/generate.mjs           write the files
//   node packages/contract/generate.mjs --check   fail if they are out of date (CI)
//
// No dependencies: plain Node 18+.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const packagesDir = join(here, '..');
const contract = JSON.parse(readFileSync(join(here, 'capabilities.json'), 'utf8'));

const TS_OUT = join(packagesDir, 'fsa-superapp-miniapp-web-sdk', 'src', 'capabilities.generated.ts');
const DART_OUT = join(packagesDir, 'fsa-superapp-miniapp-flutter-sdk', 'lib', 'src', 'capabilities.generated.dart');

const HEADER = 'GENERATED from packages/contract/capabilities.json by packages/contract/generate.mjs. Do not edit by hand.';
const TYPES = new Set(['string', 'int', 'number', 'bool', 'enum', 'object']);
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

// ---------- validate and resolve ----------
const pascal = (s) => s.replace(/(^|[_\-\s$])([a-z0-9])/gi, (_, __, c) => c.toUpperCase());

function fail(msg) {
  console.error(`capabilities.json: ${msg}`);
  process.exit(1);
}

function checkFields(fields, where) {
  if (!Array.isArray(fields)) fail(`${where} must be a list of fields`);
  const seen = new Set();
  for (const f of fields) {
    if (!IDENT.test(f.name || '')) fail(`${where}: bad field name "${f.name}"`);
    if (seen.has(f.name)) fail(`${where}: "${f.name}" appears twice`);
    seen.add(f.name);
    if (!TYPES.has(f.type)) fail(`${where}.${f.name}: unknown type "${f.type}"`);
    if (f.type === 'enum' && !(Array.isArray(f.values) && f.values.length && f.values.every((v) => IDENT.test(v)))) {
      fail(`${where}.${f.name}: enum needs "values" (identifiers)`);
    }
  }
  return fields;
}

const shared = contract.shared || {};
const caps = contract.capabilities.map((c) => {
  if (!/^[a-z][a-z0-9_]*$/.test(c.key || '')) fail(`bad capability key "${c.key}"`);
  if (!IDENT.test(c.method || '')) fail(`${c.key}: bad method name "${c.method}"`);
  let resultType = `${pascal(c.key)}Result`;
  let result = c.result;
  let example = c.example;
  if (typeof result === 'string') {
    const s = shared[result];
    if (!s) fail(`${c.key}: unknown shared result "${result}"`);
    resultType = `${pascal(result.replace(/^\$/, ''))}Result`;
    result = s.result;
    if (example === c.result) example = s.example;
  }
  return {
    ...c,
    paramsType: `${pascal(c.key)}Params`,
    params: checkFields(c.params || [], `${c.key}.params`),
    resultType,
    result: checkFields(result, `${c.key}.result`),
    example,
  };
});
if (new Set(caps.map((c) => c.key)).size !== caps.length) fail('a capability key appears twice');
if (new Set(caps.map((c) => c.method)).size !== caps.length) fail('a method name appears twice');

// Result types, once each (shared ones are used by several capabilities)
const resultTypes = new Map();
for (const c of caps) if (!resultTypes.has(c.resultType)) resultTypes.set(c.resultType, c.result);

const doc = (text, indent = '') => (text ? `${indent}/** ${text.replace(/\*\//g, '* /')} */\n` : '');
const dartDoc = (text, indent = '') => (text ? `${indent}/// ${text}\n` : '');

// ---------- TypeScript ----------
function tsType(f) {
  switch (f.type) {
    case 'string': return 'string';
    case 'int':
    case 'number': return 'number';
    case 'bool': return 'boolean';
    case 'enum': return f.values.map((v) => `'${v}'`).join(' | ');
    case 'object': return 'Record<string, unknown>';
  }
}

function tsInterface(name, fields, resultSide) {
  if (!fields.length) return `export type ${name} = Record<string, never>;\n`;
  let out = `export interface ${name} {\n`;
  for (const f of fields) {
    out += doc(f.description, '  ');
    const nullable = resultSide && f.optional ? ' | null' : '';
    out += `  ${f.name}${f.optional ? '?' : ''}: ${tsType(f)}${nullable};\n`;
  }
  return out + '}\n';
}

function generateTs() {
  let out = `// ${HEADER}\n// Mini App Contract version ${contract.version}.\n\n`;
  out += `export const CONTRACT_VERSION = '${contract.version}';\n\n`;
  out += `/** Every capability key the Super App offers. */\n`;
  out += `export const CAPABILITY_KEYS = [\n${caps.map((c) => `  '${c.key}',`).join('\n')}\n] as const;\n`;
  out += `export type CapabilityKey = (typeof CAPABILITY_KEYS)[number];\n\n`;
  out += `/** Error codes a capability call can fail with. */\n`;
  out += `export const CapabilityErrorCode = {\n`;
  for (const e of contract.errorCodes) out += doc(e.description, '  ') + `  ${e.name}: '${e.code}',\n`;
  out += `} as const;\nexport type CapabilityErrorCodeValue = (typeof CapabilityErrorCode)[keyof typeof CapabilityErrorCode];\n\n`;
  for (const c of caps) out += doc(`Input of \`${c.key}\`.`) + tsInterface(c.paramsType, c.params, false) + '\n';
  for (const [name, fields] of resultTypes) out += tsInterface(name, fields, true) + '\n';
  out += `/** Input and output of each capability: requestCapability(key, params) is typed by this. */\n`;
  out += `export interface CapabilityContract {\n`;
  for (const c of caps) {
    out += doc(c.description, '  ');
    out += `  ${c.key}: { params: ${c.paramsType}; result: ${c.resultType} };\n`;
  }
  out += `}\n\n`;
  out += `/** Sample results, used by the browser dev mock. */\n`;
  out += `export const CAPABILITY_EXAMPLES: { [K in CapabilityKey]: CapabilityContract[K]['result'] } = {\n`;
  for (const c of caps) out += `  ${c.key}: ${JSON.stringify(c.example)},\n`;
  out += `};\n`;
  return out;
}

// ---------- Dart ----------
const dartReserved = new Set(['default', 'new', 'class', 'enum', 'in', 'is', 'var', 'final', 'const', 'switch', 'case']);
const dartEnumName = (c, f) => `${pascal(c.key)}${pascal(f.name)}`;

function dartType(f, enumName) {
  switch (f.type) {
    case 'string': return 'String';
    case 'int': return 'int';
    case 'number': return 'double';
    case 'bool': return 'bool';
    case 'enum': return enumName ?? 'String';
    case 'object': return 'Map<String, Object?>';
  }
}

function dartRead(f) {
  const v = `json['${f.name}']`;
  const opt = !!f.optional;
  switch (f.type) {
    case 'string':
    case 'enum': return opt ? `${v} as String?` : `${v} as String`;
    case 'int': return opt ? `(${v} as num?)?.toInt()` : `(${v} as num).toInt()`;
    case 'number': return opt ? `(${v} as num?)?.toDouble()` : `(${v} as num).toDouble()`;
    case 'bool': return opt ? `${v} as bool?` : `${v} as bool`;
    case 'object': return opt ? `(${v} as Map?)?.cast<String, Object?>()` : `(${v} as Map).cast<String, Object?>()`;
  }
}

function dartClass(name, fields) {
  let out = `class ${name} {\n  const ${name}(${fields.length ? '{' + fields.map((f) => `${f.optional ? '' : 'required '}this.${f.name}`).join(', ') + '}' : ''});\n\n`;
  out += `  factory ${name}.fromJson(Map<String, Object?> json) => ${name}(\n`;
  for (const f of fields) out += `        ${f.name}: ${dartRead(f)},\n`;
  out += `      );\n\n`;
  for (const f of fields) {
    out += dartDoc(f.description, '  ');
    out += `  final ${dartType(f)}${f.optional ? '?' : ''} ${f.name};\n`;
  }
  out += `\n  Map<String, Object?> toJson() => {\n`;
  for (const f of fields) out += `        '${f.name}': ${f.name},\n`;
  out += `      };\n}\n`;
  return out;
}

function generateDart() {
  let out = `// ${HEADER}\n// Mini App Contract version ${contract.version}.\n\n`;
  out += `import 'dart:convert';\n\nimport 'miniapp_context.dart';\n\n`;
  out += `const contractVersion = '${contract.version}';\n\n`;
  out += `/// Every capability key the Super App offers.\nabstract final class CapabilityKeys {\n`;
  for (const c of caps) out += dartDoc(c.description, '  ') + `  static const ${c.method} = '${c.key}';\n`;
  out += `\n  static const all = [${caps.map((c) => c.method).join(', ')}];\n}\n\n`;
  out += `/// Error codes a capability call can fail with ([CapabilityException.code]).\nabstract final class CapabilityErrorCodes {\n`;
  for (const e of contract.errorCodes) out += dartDoc(e.description, '  ') + `  static const ${e.name} = '${e.code}';\n`;
  out += `}\n\n`;

  for (const c of caps) {
    for (const f of c.params.filter((p) => p.type === 'enum')) {
      const bad = f.values.find((v) => dartReserved.has(v));
      if (bad) fail(`${c.key}.${f.name}: enum value "${bad}" is a Dart keyword`);
      out += `/// Values of ${c.method}(${f.name}: ...), sent by name.\nenum ${dartEnumName(c, f)} { ${f.values.join(', ')} }\n\n`;
    }
  }
  for (const [name, fields] of resultTypes) out += dartClass(name, fields) + '\n';

  out += `/// Typed calls for each capability. Each one runs [SuperAppCapabilities.requestCapability]\n`;
  out += `/// and throws [CapabilityException] when the Super App refuses or the call fails.\n`;
  out += `extension CapabilityCalls on SuperAppCapabilities {\n`;
  for (const c of caps) {
    out += dartDoc(`${c.description} (\`${c.key}\`)`, '  ');
    const args = c.params.map((f) => {
      const t = dartType(f, f.type === 'enum' ? dartEnumName(c, f) : undefined);
      return f.optional ? `${t}? ${f.name}` : `required ${t} ${f.name}`;
    });
    out += `  Future<${c.resultType}> ${c.method}(${args.length ? '{' + args.join(', ') + '}' : ''}) async {\n`;
    if (!c.params.length) {
      out += `    final data = await requestCapabilityMap(CapabilityKeys.${c.method}, const {});\n`;
    } else {
      out += `    final data = await requestCapabilityMap(CapabilityKeys.${c.method}, {\n`;
      for (const f of c.params) {
        const wire = f.type === 'enum' ? `${f.name}.name` : f.name;
        out += f.optional ? `      if (${f.name} != null) '${f.name}': ${wire},\n` : `      '${f.name}': ${wire},\n`;
      }
      out += `    });\n`;
    }
    out += `    return ${c.resultType}.fromJson(data);\n  }\n\n`;
  }
  out = out.replace(/\n\n$/, '\n');
  out += `}\n\n`;
  out += `/// Sample results by capability key, used by the sandbox runner.\n`;
  out += `final Map<String, Map<String, Object?>> capabilityExamples = (jsonDecode(_examples) as Map).map(\n`;
  out += `  (k, v) => MapEntry(k as String, (v as Map).cast<String, Object?>()),\n);\n\n`;
  const examples = Object.fromEntries(caps.map((c) => [c.key, c.example]));
  const json = JSON.stringify(examples);
  if (json.includes("'''")) fail('examples must not contain three single quotes');
  out += `const _examples = r'''${json}''';\n`;
  return out;
}

// ---------- write or check ----------
const outputs = [
  [TS_OUT, generateTs()],
  [DART_OUT, generateDart()],
];
const check = process.argv.includes('--check');
let stale = 0;
for (const [file, text] of outputs) {
  const current = existsSync(file) ? readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : null;
  if (current === text) continue;
  if (check) {
    console.error(`Out of date: ${file}`);
    stale++;
  } else {
    writeFileSync(file, text);
    console.log(`Wrote ${file}`);
  }
}
if (check && stale) {
  console.error('Run: node packages/contract/generate.mjs');
  process.exit(1);
}
if (!check || !stale) console.log(`Contract ${contract.version}: ${caps.length} capabilities.`);
