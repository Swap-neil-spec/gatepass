# Resolved paths and tool definitions

25 November 2026. This note is the binding a version 3 Decision Record adds on top of the argument hash. The verifier contract is [DECISION_RECORD.md](DECISION_RECORD.md). Version 1 and version 2 records stay valid.

## Tool definition hash

`toolDefinitionHash` is `sha256:` plus 64 hex characters of the canonical JSON of:

```json
{ "name": "write_file", "description": "Write a file", "inputSchema": { "type": "object" } }
```

`description` is the string the server sent, or `""` when it sent none. `inputSchema` is the schema object, or `null` when the server sent none. Canonical form sorts object keys and omits undefined, the same function as the rest of the record. A schema the canonicalizer cannot hash leaves `toolDefinitionHash` null, and the call is not pinned.

The gate hashes the tool when it reads `tools/list`, and again when that list changes. The hash is frozen into the approval. Before the tool runs, the gate hashes the current definition. A difference refuses the call. The record of that refusal binds the definition it saw at execution.

## Resolved targets

The gate walks argument objects two levels deep. A string value whose key normalizes to `path`, `file`, `filepath`, `filename`, `target`, `dest`, `destination`, `cwd`, `directory`, or `dir` is a target. Normalization lowercases the key and removes characters that are not letters or digits, so `file_path` and `filePath` are the same key. Values that contain `://` are left alone. Nested keys are dotted, such as `file.path`.

Each target is `{ "key", "input", "resolved" }`. `input` is the string in the arguments. `resolved` is the absolute path after `realpath`. If the leaf does not exist and the parent does, the parent is resolved and the leaf name is joined back on. The array is sorted by `key`, then by `input`.

`targetHash` is the SHA-256 of the canonical JSON of that array. An empty array still has a hash, so a record that bound no path does not look like a record that omitted the field.

The approval page shows each resolved path. The same resolution runs again immediately before forward. A different `resolved` value refuses the call. That is the check for a symlink that moved between approval and execution, including a path written with `..` that lands outside the directory the person saw.

## What a verifier does

Given the targets or the tool definition, recompute the hash and compare. A mismatch is Tampered (`target_mismatch` or `tool_definition`). If the caller asked for the check and the record has no binding, the result is Tampered (`target_unbound` or `tool_unbound`). Silence is not a pass.
