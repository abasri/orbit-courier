// End-to-end quest board test against Stellar testnet (real transactions).
// Boots the API on an ephemeral port, then: post quest (Soroban escrow
// lock by default, classic with ESCROW_MODE=classic) -> accept -> forged
// run rejected -> complete (proof anchor + contract release).
import { server } from "./server.mjs";

await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
const call = async (method, path, body, expectOk = true) => {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (expectOk && !res.ok) throw new Error(`${method} ${path}: ${data.error || res.status}`);
  return { ok: res.ok, data };
};
const assert = (cond, msg) => { if (!cond) throw new Error(`assert: ${msg}`); };

try {
  const { data: state } = await call("GET", "/api/state");
  console.log(`escrowMode=${state.escrowMode} contract=${state.contractId}`);
  console.log("accounts:", JSON.stringify(state.accounts, null, 2));

  const { data: posted } = await call("POST", "/api/quests", {
    title: "Deliver the moon parcel",
    from: "Orbit Station",
    to: "Crater Market",
    rewardXLM: 25,
  });
  const quest = posted.quest;
  console.log(`posted ${quest.id} status=${quest.status} mode=${quest.escrowMode} onChain=${quest.onChainQuestId} lockTx=${quest.txs.lock}`);
  assert(!("deliveryCode" in quest), "delivery code must never leave the server");
  if (state.escrowMode === "soroban" && !quest.fallbackReason) {
    assert(quest.escrowMode === "soroban", "quest should lock in the Soroban contract");
    assert(Number.isInteger(quest.onChainQuestId), "on-chain quest id recorded");
    assert(quest.contractId === state.contractId, "contract id recorded");
  }

  const { data: accepted } = await call("POST", `/api/quests/${quest.id}/accept`, {});
  console.log(`accepted status=${accepted.quest.status} courier=${accepted.quest.courier}`);

  const forged = await call("POST", `/api/quests/${quest.id}/complete`, {
    runData: "route:Orbit Station>Crater Market|time:35s|score:99999|stars:6|hits:1",
  }, false);
  assert(!forged.ok, "forged runData rejected");
  console.log(`forged run rejected: ${forged.data.error}`);

  const { data: doneData } = await call("POST", `/api/quests/${quest.id}/complete`, {
    runData: "route:Orbit Station>Crater Market|time:38s|score:640|stars:6|hits:1",
  });
  const done = doneData.quest;
  console.log(`completed status=${done.status} proofHash=${done.proofHash}`);
  console.log(`proofTx=${done.txs.proof}`);
  console.log(`releaseTx=${done.txs.release}`);
  assert(done.status === "completed" && done.txs.release, "quest completed with release tx");

  const { data: after } = await call("GET", "/api/state");
  console.log("balances after:", JSON.stringify(after.accounts, null, 2));
  console.log("E2E OK");
} finally {
  server.close();
}
