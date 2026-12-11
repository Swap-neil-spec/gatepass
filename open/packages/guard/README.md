# @gatepass/guard

MCP proxy that blocks a tool call until a valid exact-action Decision Record is present.

Put Guard behind the gateway you already run. Guard does not replace that gateway, does not mint tokens, and does not open an approval page. Point the gateway at Guard, and point Guard at the tool server.

```bash
gatepass-guard --policy policy.json --upstream http://127.0.0.1:9000/mcp
```

The policy file is required. `default` must be `approve`. A destructive hint must require approval. A tool with no rule and no read-only hint requires approval. A file that cannot be parsed prevents startup.

A blocked call is not forwarded. The receipt sits in the tool call `_meta` at `com.usegatepass/receipt`. It must verify as Valid, name the same tool, bind the same arguments, and have result `recorded`. A denial, a revocation, a mismatch, and a second spend of the same receipt are refused. An upstream failure does not spend the receipt.

`GATEPASS_UPSTREAM_TOKEN` is the credential Guard uses toward the tool server. The caller's token is not copied through.

This package is Apache-2.0. It is not published yet. Nothing here is a public launch.
