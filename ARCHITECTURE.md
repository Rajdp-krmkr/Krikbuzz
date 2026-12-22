# Krikbuzz Live — Architecture

## System Diagram

```mermaid
flowchart LR
  subgraph Client["React Mobile-First Web Client (PWA)"]
    UI["Scoreboard / Feed / Predict / Chat / Ask"]
    SW["Service Worker (network-first)"]
  end

  subgraph App["Node.js Instance(s) (Express + ws)"]
    API["REST API (/api/*)"]
    HUB["WS Hub (/ws?matchId=&since=)"]
    SIM["Ball Simulator (demo, <= 3s)"]
    AI["Async Commentary, Summary & Grounded Ask"]
  end

  PG["Postgres 16"]
  RD["Redis 7 (pub/sub)"]
  LLM["LLM Providers (Groq / Gemini / OpenRouter)"]

  UI -- "REST + Bearer JWT" --> API
  UI <-- "WebSocket" --> HUB
  API --> PG
  SIM --> PG
  SIM --> HUB
  HUB <--> RD
  HUB --> PG
  AI --> PG
  AI --> LLM
  AI -. "non-blocking updates" .-> HUB
```

## Data Model

- **`users`**: `id`, `email UNIQUE`, `password_hash`, `name`, `role CHECK (role IN ('fan', 'admin'))`, `created_at`
- **`matches`**: `id PK`, `title`, `status`, `team_a`, `team_b`, `batting_team`, `bowling_team`, `venue`, `overs_limit`, `created_at`
- **`balls`**: `PRIMARY KEY (match_id, seq)`, `innings`, `over`, `ball_in_over`, `legal`, `runs`, `extras`, `extra_type`, `wicket`, `batsman`, `bowler`, `commentary`, `created_at`
- **`predictions`**: `id`, `match_id`, `user_id`, `innings`, `over`, `bucket CHECK (bucket IN ('0-5','6-10','11+'))`, `points`, `UNIQUE (match_id, user_id, innings, over)`
- **`chat_messages`**: `id`, `match_id`, `user_id`, `name`, `text`, `created_at`

### Sequence Allocation
`insertBall` opens a transaction, locks the `matches` row (`SELECT id FROM matches WHERE id = $1 FOR UPDATE`), computes `COALESCE(MAX(seq), 0) + 1`, and inserts the row. Two concurrent writers cannot emit the same `seq`.

### Realtime Events (`/ws?matchId=<id>&since=<seq>`)
- `ball` (required contract, replayed from Postgres when `seq > since`, deduplicated against live buffer)
- `commentary` (async AI or Hinglish fallback updating a previously delivered ball)
- `runup` (optional spoiler-free lead-in emitted when `SIMULATOR_MODE=broadcast`)
- `chat` (moderated, rate-limited fan chat message)
- `leaderboard` (broadcast after each over completes and predictions are scored; clients also refresh `Your Picks`)
- `prediction_votes` (live vote counts per bucket for the over poll bar chart)
- `innings_summary` (1 summary sentence + 3 highlights when an innings concludes)

### Client Resilience & Dead-Socket Watchdog (`client/src/socket.js`)
- Tracks `online` / `offline` and `visibilitychange` events to pause retries offline and reconnect immediately when internet or the tab returns — no full page reload required.
- Runs a 3s watchdog that detects half-open dead Wi-Fi sockets (no incoming WS message for `10s` while `readyState === OPEN`), flips status to `reconnecting`, and opens a fresh socket from `since=${lastSeq}`.
- Manual **Refresh** button performs a soft sync (`GET /balls?since=`, chat, leaderboard, predictions) plus an immediate WS reconnect.

### Dual Simulator Mode (`server/simulator.js`)
- **`fixed` (default)**: Guaranteed `<= 3000 ms` cadence (`SIMULATOR_INTERVAL_MS=2800`), never blocking on LLM latency.
- **`broadcast` (optional)**: Emits a spoiler-free `runup` lead-in, bowls the ball, waits for commentary/fallback, then pauses `POST_COMMENTARY_DELAY_MS`.

## Key Trade-offs

| Decision | Trade-off |
| --- | --- |
| Single Node process (API + WS + simulator) | Simple deployment and zero internal RPC; horizontally scalable via Redis pub/sub (`G1`) when needed. |
| Derived scorecard (`server/scorecard.js`) | Always exact to the ball and immune to drift; trades minimal CPU per render for guaranteed consistency. |
| In-memory chat rate limiter | Zero extra dependency per single node; multi-instance production should move the sliding window to Redis sorted sets. |
| Multi-provider LLM chain + deterministic fallback | High resilience when a free-tier key hits limits or is unset; keeps the live ball feed completely decoupled from LLM latency. |
| Plain flat CSS (no gradients / no CSS framework) | Fast load, crisp scorecard readability, easy to inspect and modify without utility-class noise. |

## What Breaks First at 100,000 Fans

1. **WebSocket fan-out on one Node instance**: 100k concurrent sockets + JSON serialization per ball exhausts memory and event-loop time. **Fix**: run a fleet of stateless WS gateways behind Redis pub/sub (already implemented in `server/redisBus.js`) and shard by match.
2. **Postgres write/read bursts**: Chat messages, predictions, and reconnect `seq > since` replays spike DB load. **Fix**: read replicas for replay queries, Redis cache for recent balls, and connection pooling (PgBouncer).
3. **LLM latency & quotas**: Live commentary or Ask spikes hit provider limits. **Fix**: keep commentary async (already done), cache common Ask questions per `seq`, and use multi-provider fallback (already implemented in `server/llm.js`).
