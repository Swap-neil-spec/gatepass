# Compose

Local stack for Guard, the MCP approval server, a tool server, Postgres, the OpenTelemetry collector, Prometheus, and Grafana.

```bash
docker compose -f deploy/compose/docker-compose.yml up --build
```

| Service | Port | Role |
| --- | --- | --- |
| approval | 8787 | MCP approval server |
| guard | 8788 | Fail-closed MCP proxy |
| tools | 9000 | Local tool server with `get_balance` and `send_wire` |
| postgres | 5432 | Durable store for Guard and the approval server |
| otel | 4318 | OpenTelemetry collector |
| prometheus | 9090 | Metrics scrape of the collector |
| grafana | 3000 | Dashboard from `deploy/observability/grafana-dashboard.json` |

Guard forwards `get_balance` when the policy names it allow. `send_wire` waits for a Valid exact-action receipt.

OAuth is off. The services use host networking and bind to loopback.
