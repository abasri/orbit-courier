# Soroban escrow contract

On-chain escrow enforcing the Orbit Courier rules:

- `create_quest(sender, token, reward, proof_hash, deadline)` — locks the
  reward in the contract; `proof_hash` is SHA-256 of the expected
  proof-of-delivery preimage (the finished game run data).
- `submit_proof(courier, quest_id, proof)` — releases the reward to the
  courier if SHA-256(proof) matches and the deadline has not passed.
- `refund(quest_id)` — sender reclaims the lock after the deadline with no
  valid proof.
- `get_quest(quest_id)` — read quest state.

Source: `escrow/src/lib.rs` (soroban-sdk 25). Unit test covers
lock → wrong proof rejected → release, and refund after deadline:

```sh
cd escrow && cargo test
stellar contract build   # wasm32v1-none
```

## Testnet deployment (20 Dec 2026)

Deployed and exercised end-to-end on Stellar testnet via
`node contracts/deploy-testnet.mjs` (fresh Friendbot accounts; the
`stellar` CLI could not reach the RPC through this machine's proxy, so
deployment uses the JS SDK):

- Contract ID: `CCOPR7UJX3P4T3WB4NCDYLZDM5GMSEAJNQSHO7Z5YOPBMQHX5QLXHLZI`
- Wasm upload tx: `7e2ef967b29f93ccf4393893ed70b3baa4d20cfaa4ab55fd8634434b455848ed`
- Deploy tx: `3a0486f325f50b47587fa68b1ca1fe0742797e525f49986c39322d7b5d8a7646`
- `create_quest` (lock 25 XLM) tx:
  `030cbb09dd02a4a990d5fab8239ca9be628da583204180471be4e65cd3f1d7eb`
- `submit_proof` (game run data → release) tx:
  `6386d6adddbc45ddf47101f2d8d93fd3ae3f41ba6bbf61641df64a51d72b4019`
- Courier balance after release: 10,024.9988809 XLM testnet.

Wired to the quest board API on 20 Dec 2026 (`src/soroban.mjs` +
`src/quest-board.mjs`, Soroban mode is the default, classic payments
remain the fallback). The board commits SHA-256(delivery code) at post
time and submits the code only after the courier's game run validates.
Proof via `npm run demo` (on-chain quests #4/#5): lock
`cdbfaf38101c84ef1fd81e691e50011f9c000eadc177b9cce4b5685dee837692`,
release `e45cbbb4b3275502c47e1c5e6477fcc42eb86d22e208b5649676e2b21c4cd22f`,
refund `1a057a4c7a32614f30a5080edee048988c0e8a483ab1031075150be0071c97a3`.
