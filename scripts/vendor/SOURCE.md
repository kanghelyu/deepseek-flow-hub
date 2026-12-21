# Vendored DeepSeek Flow hub protocol

These files are **read-only copies** of the authoritative public workflow hub
protocol from the DeepSeek Flow plugin. The hub repository does not define a
second dialect: it vendors the plugin's modules byte-for-byte so pull request
checks can validate packages and `index.json` without installing the plugin or
any npm dependency.

## Source

| Field | Value |
| --- | --- |
| Upstream repository | [kanghelyu/dsh-deepseek-flow](https://github.com/kanghelyu/dsh-deepseek-flow) |
| Upstream directory | `lib/` |
| Upstream plugin version | `0.11.1` (adds the MITNC-1.0 license option to the hub protocol) |
| Protocol id | `deepseek-flow-workflow/1` |
| Vendored on | 2026-12-21 |
| Upstream license | MITNC-1.0 (MIT + NO CLAUDE) |

| Vendored file | Bytes | SHA-256 |
| --- | ---: | --- |
| `hub-protocol.js` | 25897 | `16c8d9b04dae1d04827411375188b0462d79d04c9ee5d2350190ea57daaafcf0` |
| `flow-validation.js` | 5847 | `6410e58d2f8737c96c9857a0e437cee678ebd6d9e06f15cfdb4102f3d2357d80` |
| `condition-gates.js` | 4352 | `7932da659d5790e4f2f4951035000b14eb7816ecd0222205835aad6058ae253f` |
| `graph-analysis.js` | 5149 | `d27ea7895c789c77602fedd8cf0e51c2f216166e374c02e5f63484a439f42314` |
| `logic-semantics.js` | 11713 | `850a4276a9c415451c2083cc3b1c8566d1c07f886708edb5812bb40902bf367d` |

`hub-protocol.js` imports the other four files by relative specifier, so the
set is self-contained inside this directory. `manifest.json` records the same
hashes and sizes for machine verification. `scripts/validate.mjs` refuses to
validate the catalog if a vendored file is missing, modified, unlisted, or if
the manifest disagrees with the protocol constants this repository implements.

## Rules

- **Do not edit these files by hand.** A protocol change starts upstream in the
  plugin's `lib/` directory, is released there, and is then vendored here.
- Keep every file **byte-identical** to the upstream original. Line endings,
  comments and formatting are part of the checksum.
- Do not add extra `.js` files to this directory. Tests, build helpers and
  fixtures belong under `scripts/` or `test/`.

## Refresh procedure (maintainers)

Run from the repository root, with the plugin checkout available at
`../dsh-deepseek-flow` (or pass `--plugin <dir>` to the seed generator):

```powershell
# 1. Copy the authoritative modules byte-for-byte.
Copy-Item ..\dsh-deepseek-flow\lib\hub-protocol.js, `
          ..\dsh-deepseek-flow\lib\flow-validation.js, `
          ..\dsh-deepseek-flow\lib\condition-gates.js, `
          ..\dsh-deepseek-flow\lib\graph-analysis.js, `
          ..\dsh-deepseek-flow\lib\logic-semantics.js scripts\vendor\

# 2. Recompute sizes and SHA-256 for manifest.json and the table above.
node -e "const fs=require('fs'),c=require('crypto');for(const f of fs.readdirSync('scripts/vendor').filter(n=>n.endsWith('.js')).sort()){const b=fs.readFileSync('scripts/vendor/'+f);console.log(f,b.length,c.createHash('sha256').update(b).digest('hex'))}"

# 3. Update manifests, docs and seeds if the protocol changed, then verify.
node scripts/test.mjs
node scripts/validate.mjs
node scripts/build-index.mjs --check
```

`scripts/seeds/generate-seeds.mjs` also verifies, before generating anything,
that the vendored files match the plugin's `lib/` files it imports. If upstream
and vendor disagree, refresh the vendor directory first instead of generating
packages from a mismatched protocol.

## License

These files are distributed under the MITNC-1.0 (MIT + NO CLAUDE) License, like the upstream plugin. See the repository's [LICENSE](../../LICENSE) and [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md) for third-party components that retain their own licenses.
