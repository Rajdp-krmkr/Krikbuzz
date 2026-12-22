# Krikbuzz Live

A mobile-first real-time cricket match centre with sequenced WebSocket replay, over predictions, moderated fan chat, and grounded AI commentary/Q&A.

**Live demo (incognito-ready):**
- Render: https://krikbuzz-z3eg.onrender.com/
- Custom domain: https://krikbuzz.rajdpkrmkr.me *(when DNS verification finishes on Render)*

Built with a flat, zero-gradient editorial scorecard UI (no AI-template styling) so it feels like a real match centre you keep open throughout an innings.

## Quickstart (Local)

1. Copy `.env.example` to `.env` and fill in your local values:
   ```bash
   cp .env.example .env
   ```
   Required: `JWT_SECRET`.
   Optional for seeded logins: `ADMIN_PASSWORD`, `FAN_PASSWORD`.
   Optional for AI (supports multiple fallback keys): `LLM_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`.

2. Start Postgres 16 and Redis 7:
   ```bash
   docker compose up -d postgres redis
   ```

3. Install dependencies, migrate, seed, and build:
   ```bash
   npm install
   npm run migrate
   npm run seed
   npm run build
   ```

4. Start the app:
   ```bash
   npm start
   ```
   Open `http://localhost:3000` (works in an incognito window with zero login required to watch the live `demo` match).

### Multi-instance Redis pub/sub demo (G1)

Run two app instances behind Redis pub/sub + Postgres:
```bash
docker compose --profile scale up --build
```
- Instance 1 (`app1`, simulator enabled): `http://localhost:3001`
- Instance 2 (`app2`, simulator disabled, receives balls via Redis pub/sub): `http://localhost:3002`

## Simulator Modes

- **Default (`SIMULATOR_MODE=fixed`)**: Bowls strictly every **`2800 ms`** (`<= 3 s`, capped at `3000 ms`) without waiting for LLM commentary — AI/fallback updates each ball asynchronously as soon as it finishes.
- **Optional (`SIMULATOR_MODE=broadcast`)**: Spoiler-free bowler run-up (`RUNUP_DELAY_MS=1800`) → ball → wait for commentary → pause (`POST_COMMENTARY_DELAY_MS=5000`).

## Environment Variables

See [`.env.example`](.env.example). No real secrets are committed to this repository.

## Demo Logins (seeded from `.env`)

- **Admin**: `admin@krikbuzz.local` / value of `ADMIN_PASSWORD` in your `.env`
- **Fan**: `fan@krikbuzz.local` / value of `FAN_PASSWORD` in your `.env`

Anyone can also sign up directly via the **Log in → Sign up** flow (always receives role `fan`).

## Feature Status

| ID | Requirement | Status |
| --- | --- | --- |
| M1 | Auth & server-enforced roles (`fan`, `admin`) | Done |
| M2 | Live feed, sequenced balls, exact derived scorecard (legal balls only) | Done |
| M3 | WebSocket fan-out (< 1s) + reconnect replay (`since=<seq>`) | Done |
| M4 | Over predictions (lock at over start, 10/3/0 scoring, live leaderboard, live vote bar chart, live Your Picks refresh) | Done |
| M5 | Fan chat (realtime, 5 msg/10s rate limit → 429, strict EN/HI + obfuscation moderation → 422) | Done |
| M6 | AI commentary (non-blocking Hinglish, Groq `reasoning_effort: low` + multi-key fallback) + grounded Ask (`RR`/`RRR`/chase math) | Done |
| M7 | Responsive flat zero-gradient UI, skeletons, icons, offline/watchdog recovery, manual refresh, zero-shift moment banner, Manhattan chart, compact mobile header, back-to-top, a11y (`Esc` + arrow keys) | Done |
| G1 | Redis pub/sub multi-instance WS hub (verified `app1` → `app2` in 66 ms) | Done |
| G2 | Innings summary with 3 highlights when an innings ends | Done |
| Bonus | PWA offline scorecard (`sw.js` network-first) | Done |
| Bonus | Wicket push notifications (explicit opt-in button) | Done |
| Bonus | Voice "Ask the match" (`MicIcon`, toggle stop, live interim transcript, clear errors) | Done |

## Required API & WebSocket Contract

- `GET /api/health` → `{ "status": "ok" }`
- `POST /api/auth/signup` `{ email, password, name }` → `{ "token", "user" }`
- `POST /api/auth/login` `{ email, password }` → `{ "token", "user" }`
- `GET /api/matches`
- `GET /api/matches/:id/balls?since=<seq>` → `{ "balls": [...] }`
- `WS /ws?matchId=<id>&since=<seq>` → `{ "type": "ball", "seq": <int>, ... }`
- `POST /api/matches/:id/predictions` `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`)
- `GET /api/matches/:id/predictions/summary?innings=<1|2>&over=<int>` *(extra public poll endpoint for the live fan bar chart)*
- `GET /api/matches/:id/leaderboard`
- `POST /api/matches/:id/chat` `{ text }`
- `POST /api/matches/:id/ask` `{ question }` → `{ "answer": "..." }`
- `POST /api/matches/:id/simulate` (admin only)

## Running Tests

Unit tests (no DB required):
```bash
npm test
```

Full integration tests (requires Postgres & Redis running and `.env` configured):
```bash
KRIKBUZZ_INTEGRATION=1 npm test
```

### Latest Verified Results
- **Integration suite (`KRIKBUZZ_INTEGRATION=1 npm test`)**: **7/7 test files, 16/16 tests passed**
  - Health, auth signup/login, server-enforced fan `403` on `/simulate`
  - Chat rate limit: 5 × `201`, 6th message → `429`
  - Chat moderation: abusive message → `422`
  - Predictions: duplicate pick → `409`, locked over → `409`
  - WebSocket reconnect replay: exact ascending `seq` order after `since`
  - **50 concurrent WebSocket clients**: all 50 received a live ball in **625 ms** (< 1 s requirement)
- **G1 Multi-instance Redis pub/sub (`app1` `:3001` → `app2` `:3002`)**: passed in **66 ms** cross-instance latency
- **Production build (`npm run build`)**: passed cleanly with zero CSS gradients and zero secret leaks in tracked files
- **Live Render deployment (`https://krikbuzz-z3eg.onrender.com/`)**: `/api/health`, `/api/matches`, `/api/matches/demo/ask`, `wss://` (`runup` → `ball` → `commentary`), desktop `1280×800`, and mobile `390×844` verified live with zero console/network errors

## Walkthrough Answers

1. **How does a reconnecting fan get missed balls?**
   The client tracks its highest received `seq` and opens `/ws?matchId=demo&since=<lastSeq>`. On connect, the hub subscribes the socket and buffers live events, queries Postgres for every ball with `seq > since` in ascending order, flushes the buffer skipping any `seq` already sent, and then switches to direct live fan-out. Zero missed balls, zero duplicates.

2. **How do you stop the AI from inventing stats?**
   "Ask the match" computes a strict JSON `facts` object from stored balls first. The LLM may only phrase those facts. A post-generation guardrail (`answerFromFacts` in `server/ask.js`) extracts every number from the candidate answer and rejects the response if any number does not exist in `facts`.

3. **What breaks first at 100,000 fans?**
   A single Node.js process saturates on WebSocket fan-out CPU/memory first. Next are Postgres writes during peak chat/prediction bursts, and then external LLM rate limits/latency (which is already decoupled from the live ball path).

## AI Usage Log

- **Planning & scaffolding**: Used an AI coding assistant to draft the implementation plan, Express/WebSocket boilerplate, React UI components, and Vitest cases.
- **Human review**: Reviewed every module for exact contract paths, legal-ball cricket scoring rules, transaction-safe `seq` allocation, reconnect ordering, moderation/rate-limit enforcement, and the Ask number guardrail.
