# Compose

Local stack for Guard, the MCP approval server, and a tool server.

```bash
docker compose -f deploy/compose/docker-compose.yml up --build
```

| Service | Port | Role |
| --- | --- | --- |
| approval | 8787 | MCP approval server |
| guard | 8788 | Fail-closed MCP proxy |
| tools | 9000 | Local tool server with `get_balance` and `send_wire` |

Guard forwards `get_balance` when the policy names it allow. `send_wire` waits for a Valid exact-action receipt.

OAuth is off. The services use host networking and bind to loopback.
