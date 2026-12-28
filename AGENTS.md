# Orbit Courier — agent/judge runbook

Escrowed delivery quests on Stellar **testnet**: post a quest, reward
locks in a Soroban escrow contract, a courier plays a browser delivery
run, proof-of-delivery releases the XLM. No real funds, no secrets, no
env vars required.

## Fastest verification (one command)

```sh
npm install
npm run demo
```

Expect ~1 minute, real testnet tx hashes with explorer links for lock →
proof anchor → release → refund-after-deadline, ending in `DEMO OK`.
Requires Node ≥ 18 and internet (testnet RPC/Horizon + Friendbot).

## Other entry points

- `npm start` — quest board UI + API at http://localhost:3000 (play the
  game in the browser; works on mobile).
- `npm test` — E2E assertions through the API (Soroban mode).
- `ESCROW_MODE=classic npm run demo` — same flow on the classic-payment
  fallback escrow.

## Key facts

- Escrow contract (testnet):
  `CCOPR7UJX3P4T3WB4NCDYLZDM5GMSEAJNQSHO7Z5YOPBMQHX5QLXHLZI`
  (`create_quest` / `submit_proof` / `refund` / `get_quest`;
  source `contracts/escrow/src/lib.rs`, proof in `contracts/README.md`).
- Demo sender/escrow/courier keys are generated in-memory and funded by
  Friendbot on first API call; nothing is written to disk.
- The delivery code committed to the contract is server-held until the
  game run validates; it is never exposed via the API.
- Contract refund only succeeds after the quest deadline; ledger time
  can lag wall clock a few seconds, so a refund right at the deadline
  may need one retry (the demo already retries).

## Layout

`src/quest-board.mjs` lifecycle + escrow modes · `src/soroban.mjs`
contract client · `src/server.mjs` HTTP API/UI · `src/demo.mjs`
one-command demo · `public/game.js` playable game ·
`contracts/` Soroban escrow (Rust).
