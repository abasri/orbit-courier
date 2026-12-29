# Orbit Courier — escrowed delivery quests on Stellar



Post a parcel quest, lock the reward in a **Soroban escrow contract** on
Stellar, and a courier earns it by completing the delivery run in a
playable mini-game. Proof-of-delivery releases the XLM; no delivery
before the deadline and the sender refunds through the contract.

Built for **Stellar Hacks: Full Orbit** (DoraHacks), during the
hackathon window (from 19 Dec 2026; nothing here predates it).
Built with AI assistance, directed and tested by the author.
**Testnet only** — no real funds, no secrets, no environment variables,
and no wallet extension needed: demo accounts are Friendbot-funded
testnet accounts, so the whole lock → play → release flow runs in the
browser or with one local command.

![Orbit Courier delivery run](docs/game.png)

**Watch the 78-second demo:** https://youtu.be/8Mzq2eB9x5g
**Machine-readable proof:** [`docs/proof.json`](docs/proof.json) — contract
ID, every verified tx hash, re-verification dates and rejected negative
paths in one file, no need to parse this README.

## Judge path (fastest first)

1. **Live demo, zero setup:** https://orbit-courier-kohl.vercel.app/ — click **Lock 25 XLM & play the delivery run**, no wallet.
2. **78 seconds, zero setup:** watch the demo video above — lock, forged
   run rejected, proof anchored, release, refund after deadline.
3. **One command, real testnet:** `npm install && npm run demo`
   (Node ≥ 18, ~1 minute). Expect fresh Friendbot accounts, a forged run
   rejected before money moves, tx hashes with explorer links for lock →
   proof → release → refund, ending in `DEMO OK`.
4. **Or play it locally:** `npm start`, open http://localhost:3000, click
   **▶️ Lock 25 XLM & play the delivery run** — one click locks the
   reward in the contract, accepts as courier and starts the run
   (~35 s, labelled demo quest, no wallet). The **Live on-chain proof**
   panel counts locked/released/refunded quests and links every tx to
   stellar.expert; on an accepted quest, **🛡️ Try a forged run** shows
   the rejection live before any money moves. Posting your own quest
   manually uses the same contract and rules.
5. **Verify without running anything:** contract ID and tx table under
   [Testnet proof](#testnet-proof), or [`docs/proof.json`](docs/proof.json).

## Judge check (60 seconds, then proof)

Most escrow entries lock money for invoices, freelancer milestones,
savings circles, AI-agent spending, a group pool, or a tournament
prize pool. Orbit
Courier locks **one sender's reward for one delivery job** — finishing
the playable run is the proof-of-delivery that releases it to that
courier, a forged run is rejected before any money moves, and an
undelivered job refunds the sender by contract rule.

| Criterion | Evidence in this repo |
|---|---|
| Working product (30) | One-command testnet demo (`npm run demo` → `DEMO OK`), playable browser game, [tx table](#testnet-proof) with lock/proof/release/refund hashes |
| Innovation (25) | Game run *is* the payment trigger: validated runData → proof hash anchored on-chain → Soroban `submit_proof` releases; contract-enforced refund |
| Market fit (25) | [Who it is for](#who-it-is-for): senders, couriers, quest platforms; wedge and pricing hypothesis below |
| Code quality (20) | No framework, one dependency; 10 offline unit tests for proof validation incl. boundary/tamper rejections (`npm run test:unit`), E2E testnet assertions (`npm test`), honest limitations section |

## What's real, what's demo

| | Status |
|---|---|
| Escrow custody, release + refund rules | **Real** — Soroban contract on testnet, enforced on-chain, not by the server |
| Proof-of-delivery anchor, tx hashes | **Real** — every step is a testnet transaction, linked in the proof table |
| Playable game + run validation | **Real** — browser game, server checks route/time/score ceiling before anything is anchored |
| Sender / courier accounts | **Demo** — in-memory Friendbot testnet accounts, no wallet login yet (roadmap: Freighter) |
| Quest board state | **Demo** — in-memory, resets on restart; on-chain quest state stays readable via `get_quest` |
| Run verifier | **Demo trust point** — server validates the run and holds the delivery code until then; contract enforces custody and timing (roadmap: recipient-signed codes) |

## Hackathon requirements

| Requirement | Where |
|---|---|
| Public repo, full source, clear README | This repository; what/who/how-to-run above and below |
| Runs on Stellar, contract IDs / tx hashes | Testnet contract + tx table under [Testnet proof](#testnet-proof), archived in [`docs/proof.json`](docs/proof.json) |
| Clear run instructions, env vars, one demo command | `npm install && npm run demo`; no secrets, no env vars required (optional ones listed under Commands) |
| Honest about unfinished / mocked parts | "What's real, what's demo" above + Honest status & limitations below |
| Demo video (optional) | 78-second video linked at the top |
| Built during the hackathon | From 19 Dec 2026; nothing here predates the window |

Escrow contract (testnet):
[`CCOPR7UJX3P4T3WB4NCDYLZDM5GMSEAJNQSHO7Z5YOPBMQHX5QLXHLZI`](https://stellar.expert/explorer/testnet/contract/CCOPR7UJX3P4T3WB4NCDYLZDM5GMSEAJNQSHO7Z5YOPBMQHX5QLXHLZI)

## What gets rejected (negative paths, not just the happy path)

| Attempt | Result |
|---|---|
| Forged / inflated-score runData | Rejected by validation before any proof is anchored or money moves (shown live in `npm run demo`) |
| Wrong route, impossible time (outside 25–60 s), stars/hits out of range, score below the stars floor | Rejected; covered offline by `npm run test:unit` |
| Completing after the quest deadline | Rejected — past the deadline the escrow can only be refunded |
| Refund before the deadline | Refused by the contract rule (shown in the demo); refund succeeds only after the deadline |
| Completing or refunding an already completed/refunded quest | Rejected by quest state |

## Run it (one command)

Requirements: Node.js ≥ 18 and internet access (Stellar testnet +
Friendbot).

```sh
npm install
npm run demo
```

That boots the quest board API and runs the whole story on testnet with
fresh Friendbot-funded accounts (~1 minute):

1. Sender posts a quest → **25 XLM locked** in the escrow contract
   (`create_quest`).
2. Courier accepts and runs the delivery (scripted run data, the same
   format the browser game produces). A forged run is shown being
   rejected before any money moves.
3. Proof-of-delivery hash is anchored on-chain and the contract
   **releases** the reward to the courier (`submit_proof`).
4. A second quest with a 20-second deadline goes undelivered: early
   refund is refused, after the deadline the sender **refunds** through
   the contract.

Every step prints its transaction hash and a
[stellar.expert testnet explorer](https://stellar.expert/explorer/testnet)
link. Success ends with `DEMO OK`.

## Play it in the browser

```sh
npm start        # quest board UI + API at http://localhost:3000
```

Post a quest (reward locks on-chain), accept it as courier, then
**▶️ Play delivery run**: a 3-lane courier run (~35 s, dodge meteors,
grab stars, 3 hearts; ↑/↓, W/S, swipe, or on-screen buttons). Finishing
the run anchors the proof-of-delivery and releases the escrow. Works on
a phone browser too.

## Why

Gig and courier work runs on trust: senders fear paying for deliveries
that never happen, couriers fear working for free. Orbit Courier makes
the reward visible and locked before the run starts, and releases it
only against a verifiable proof-of-delivery. The game layer turns "did
the parcel arrive?" into a run anyone can replay and check.

## Who it is for

- **Senders** (marketplace sellers, small shops, quest/bounty posters)
  who want the reward visibly locked before work starts, and an
  automatic refund if nobody delivers.
- **Couriers / gig workers** who want proof the money exists and a
  release rule nobody can move after the run.
- **Game and quest platforms** that want paid missions where finishing
  the run *is* the payment trigger — the same escrow pattern fits
  delivery gigs, in-game bounties and micro-task boards.

Why Stellar: escrow custody in a Soroban contract, sub-cent fees and
~5-second finality make a 25 XLM quest economical, and the
proof-of-delivery hash is publicly auditable on-chain. It builds on
what Stellar shipped in 2026 — Soroban smart contracts as the custody
layer, with classic payments as a documented fallback rail.

**Wedge:** start where proof is already a game — quest/bounty boards
and game platforms that pay for completed missions. The same contract
pattern then extends to real courier gigs once recipient-signed
delivery codes replace the demo verifier (roadmap). **Pricing
hypothesis (not yet charged):** a small percentage fee on released
rewards, viable because Stellar fees are sub-cent; senders pay only
for delivered work, couriers pay nothing to claim.

## How it works

```
sender ──create_quest(reward, SHA-256(delivery code), deadline)──▶ Soroban escrow
courier ──accept──▶ plays delivery run ──▶ runData
server validates runData (route/time/score/stars/hits)
courier ──anchors SHA-256(questId|courier|runData) on-chain (memo proof:…)
courier ──submit_proof(delivery code)──▶ contract releases reward ──▶ courier
no proof before deadline ──refund()──▶ contract returns reward ──▶ sender
```

- The delivery code is a recipient-style secret: only its hash is
  committed at lock time, and it is submitted to the contract only
  after the game run validates. The contract — not the server — holds
  and releases the funds, and enforces the refund deadline.
- Escrow contract (testnet):
  `CCOPR7UJX3P4T3WB4NCDYLZDM5GMSEAJNQSHO7Z5YOPBMQHX5QLXHLZI`
  — source and deployment proof in [`contracts/`](contracts/README.md).
- **Classic fallback:** `ESCROW_MODE=classic npm start` (or
  `npm run demo:classic`) runs the identical quest flow with classic
  payments + text memos (`lock:` / `proof:` / `release:` / `refund:`)
  into a demo escrow account. If a Soroban lock ever fails, the board
  falls back automatically and the quest records why
  (`fallbackReason`) — never silently.

## Testnet proof

Quest board wired to the Soroban contract, `npm run demo`, 20 Dec 2026,
fresh Friendbot accounts (sender/courier start at 10,000 XLM each):

| Step | Tx hash |
|---|---|
| Quest #4 on-chain — `create_quest`, lock 25 XLM | [`cdbfaf38101c84ef1fd81e691e50011f9c000eadc177b9cce4b5685dee837692`](https://stellar.expert/explorer/testnet/tx/cdbfaf38101c84ef1fd81e691e50011f9c000eadc177b9cce4b5685dee837692) |
| Proof-of-delivery anchor (`proof:e4821d717040fb5cea396`) | [`589ba803eb4131999f19ae350e9584c0f3d8989492c28db89ae007a921ff252a`](https://stellar.expert/explorer/testnet/tx/589ba803eb4131999f19ae350e9584c0f3d8989492c28db89ae007a921ff252a) |
| `submit_proof` — release 25 XLM to courier | [`e45cbbb4b3275502c47e1c5e6477fcc42eb86d22e208b5649676e2b21c4cd22f`](https://stellar.expert/explorer/testnet/tx/e45cbbb4b3275502c47e1c5e6477fcc42eb86d22e208b5649676e2b21c4cd22f) |
| Quest #5 on-chain — `create_quest`, lock 10 XLM | [`a68445ea6a176aee7d1db088dbc665ef78d0412abfeddc0a2c049306dd9382b1`](https://stellar.expert/explorer/testnet/tx/a68445ea6a176aee7d1db088dbc665ef78d0412abfeddc0a2c049306dd9382b1) |
| `refund` after deadline — 10 XLM back to sender | [`1a057a4c7a32614f30a5080edee048988c0e8a483ab1031075150be0071c97a3`](https://stellar.expert/explorer/testnet/tx/1a057a4c7a32614f30a5080edee048988c0e8a483ab1031075150be0071c97a3) |

Courier balance after release: 10,024.9988726 XLM (10,000 Friendbot +
25 reward − fees). The same wiring is asserted by `npm test`
(quest `qmxvhwt5bcz`, on-chain #1: lock
`548fbbf15c7c6b386525bd576c8cf15ec415094eb50aed8633d176c9837e04f3`,
proof `c5fba7d5255eec38d399f5c12f72795cdc4e4b428872cda7cdf7bc304cf47b94`,
release `782c3b59121d87dcff2ecb0eca979c58bc618b533222bc1ea2785c1284e287c1`),
and the classic fallback by `npm run test:classic` (lock
`80db1252d2f54331b934a78f5c39db42a223addefc760a4c0630646548fb04de`,
release `eada46d15d91a0df3e905fd64d0c3c60efed8d72e3b26c113703ec102430f113`).

Re-verified after the 21 Dec revision (`npm run test:unit` 5/5,
`npm test` E2E OK on-chain #9, `npm run demo` DEMO OK): quest #10
lock `f7dce7ecaf3347b81d7139f605a3c7bc7c1ad89abec18c810fff6eef78a6a349`,
release `ba368300475885629e484c98e9714c53abd9ee1709a20a933feb77974e854777`;
quest #11 refund after deadline
`919a671ddde63b441538f40c3db0fc25d9f9ee062eda23d3a433dc534a908c74`.
Re-verified again 24 Dec 2026: unit tests 5/5, E2E OK (on-chain quest
#12), demo OK (quest #13 release + #14 refund after deadline).
Unit suite expanded 25 Dec 2026 to 10 tests (time boundaries, score
ceiling +1, hits lowering the ceiling, tampered fields) — 10/10 offline.
Re-verified 28 Dec 2026 after the judge-demo UI pass (one-click demo
quest, live proof panel, forged-run button): unit 10/10, E2E OK
(on-chain quest #15, forged run rejected), demo OK (quest #16 release
+ #17 refund after deadline, early refund refused).

Earlier milestones (classic escrow cycle 19 Dec, quest board API and
playable game 20 Dec, contract deployment 20 Dec) are documented with
their tx hashes in git history and `contracts/README.md`.

## Commands

| Command | What it does |
|---|---|
| `npm run demo` | One-command full story on testnet (Soroban escrow) |
| `npm run demo:classic` | Same story on the classic-payment fallback |
| `npm start` | Quest board UI + API at http://localhost:3000 |
| `npm test` | E2E assertions against testnet (Soroban mode) |
| `npm run test:classic` | E2E assertions, classic mode |
| `npm run test:unit` | Offline unit tests for runData proof validation (no network) |

**Live hosted demo:** https://orbit-courier-kohl.vercel.app/ — click **Lock 25 XLM & play the delivery run**, no wallet.
Re-verified live 29 Dec 2026 (quest #20 locked 25 testnet XLM, tx `b0be8e25…d9f1`; forged run rejected on the live instance; `/healthz` OK).
`Dockerfile` and `render.yaml` are also included for self-hosting.
State resets on restart by design (testnet demo accounts).

Optional env: `PORT` (default 3000), `ESCROW_MODE=classic`,
`ORBIT_CONTRACT_ID` / `ORBIT_RPC_URL` to point at another deployment.
Demo keys are generated in-memory per run and never written to disk;
the first API call funds them via Friendbot.

## API

| Route | Body | Effect |
|---|---|---|
| `GET /api/state` | — | escrow mode, contract ID, demo accounts + balances |
| `GET /api/quests` | — | list quests |
| `POST /api/quests` | `{title, from, to, rewardXLM, deadlineSeconds?}` | lock reward in escrow, quest opens |
| `POST /api/quests/:id/accept` | — | courier claims the quest |
| `POST /api/quests/:id/complete` | `{runData}` | validate run, anchor proof, release reward |
| `POST /api/quests/:id/refund` | — | sender reclaims (contract: after deadline only) |

`runData` format from the game:
`route:<from>><to>|time:<sec>s|score:<n>|stars:<n>|hits:<n>` — the
server checks route, time (25–60 s, matching a real finished run),
stars (≤30), hits (≤2), and the **exact score ceiling the game can
award** (50/star + time bonus + 100/remaining heart) before releasing
anything. A plausible-looking but inflated score is rejected; this is
covered by offline unit tests (`npm run test:unit`).

## Layout

- `src/quest-board.mjs` — quest lifecycle, Soroban + classic escrow modes
- `src/soroban.mjs` — client for the deployed escrow contract
- `src/stellar.mjs` — testnet helpers (Friendbot, payments, proof hash)
- `src/server.mjs` — HTTP API + static UI (Node `http`, no framework)
- `src/demo.mjs` — one-command demo story
- `src/e2e-testnet.mjs` — end-to-end test through the API
- `public/index.html` — quest board UI
- `public/game.js` — playable delivery-run game (canvas, no deps)
- `contracts/escrow/` — Soroban escrow contract (Rust, soroban-sdk 25)
- `contracts/deploy-testnet.mjs` — deploy + exercise the contract
- `test/run-data.test.mjs` — offline proof-validation unit tests
- `Dockerfile` / `render.yaml` — hosted demo live on Vercel

## Honest status & limitations

- ✅ Working end-to-end on testnet: quest board + playable game +
  Soroban escrow (lock / proof / release / refund), classic fallback,
  one-command demo. All with real transaction hashes above.
- Demo accounts are in-memory Friendbot accounts; there is no wallet
  login yet. A production version would have sender/courier sign with
  their own wallets (e.g. Freighter) instead of server-held demo keys.
- The server validates the game run and holds the delivery code until
  then — it is a trusted verifier for *whether the run happened*, while
  the contract enforces *custody, release conditions and refund timing*.
  Hardening path: recipient-signed proof or on-chain run validation.
- Quest state is in-memory (resets on restart); on-chain quest state is
  readable any time via the contract's `get_quest`.

## Roadmap

1. Wallet login (Freighter/Varial) so senders and couriers sign their
   own transactions; stablecoin rewards (USDC) alongside XLM.
2. Recipient-signed delivery codes (the recipient, not the server,
   reveals the code) and courier reputation from on-chain quest history.
3. Persistent quest board + notifications; mainnet deployment with the
   same contract.

## License

MIT — see [LICENSE](LICENSE).
**Live demo (judge path):** https://orbit-courier-kohl.vercel.app/ — open it, click **Run judge demo**, and the quest locks on Stellar testnet, the delivery game starts, and the Live on-chain proof panel shows the contract state. The **Try a forged run** button demonstrates a rejected fake proof.
