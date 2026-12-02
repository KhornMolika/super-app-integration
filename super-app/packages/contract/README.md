# Mini App Contract

`capabilities.json` lists every device feature (capability) the Super App offers mini apps:
its key, inputs, outputs, a sample result, and the error codes. It is the one place to
change; the SDK types are generated from it.

| Generated file | Used by |
|---|---|
| `fsa-superapp-miniapp-web-sdk/src/capabilities.generated.ts` | WebView mini apps (`FSASuperApp.requestCapability`, `getLocation`...) |
| `fsa-superapp-miniapp-flutter-sdk/lib/src/capabilities.generated.dart` | Flutter mini apps (`FSASuperApp.of(context).capabilities`) |

```bash
node packages/contract/generate.mjs           # after editing capabilities.json
node packages/contract/generate.mjs --check   # CI: fails if the generated files are out of date
```

## Adding a capability

1. Write the handler in `lib/core/miniapp/bridge/handlers/` (or finish the skeleton the
   Backoffice capability generator made) and set `implemented` to true.
2. Describe it in `capabilities.json`: `key` (as the handler), `method` (the SDK call name),
   `params`, `result`, `example`.
3. Run `node packages/contract/generate.mjs`, then publish new SDK versions.

`test/capability_contract_test.dart` fails while the contract and the handlers disagree.

Field types: `string`, `int`, `number`, `bool`, `enum` (with `values`), `object`.
Mark a field `"optional": true` when it can be missing.
