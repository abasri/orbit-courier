// One-command Orbit Courier demo:  npm run demo
//
// Boots the quest board API on an ephemeral port and runs the full story
// against Stellar testnet with fresh Friendbot accounts (no secrets, no
// real funds):
//   1. post a quest     -> reward locked in the Soroban escrow contract
//   2. courier accepts, "plays" the delivery run (scripted run data, the
//      same format public/game.js produces)
//   3. complete         -> proof-of-delivery hash anchored on-chain, the
//      contract releases the reward to the courier
//   4. second quest with a 20s deadline, nobody delivers, sender refunds
//      through the contract after the deadline
// Set ESCROW_MODE=classic to run the same story on the classic fallback.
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
const step = (n, text) => console.log(`\n[${n}] ${text}`);
const tx = (label, quest, key) => console.log(`    ${label}: ${quest.txs[key]}\n    ${quest.txLinks[key]}`);

try {
  const { data: state } = await call("GET", "/api/state");
  console.log("Orbit Courier demo — Stellar testnet");
  console.log(`escrow mode: ${state.escrowMode} · contract: ${state.contractId}`);
  for (const [role, a] of Object.entries(state.accounts)) {
    console.log(`  ${role}: ${a.publicKey} (${a.balanceXLM} XLM)`);
  }

  step(1, "Sender posts a quest — 25 XLM locked in escrow");
  const { data: posted } = await call("POST", "/api/quests", {
    title: "Deliver the moon parcel",
    from: "Orbit Station",
    to: "Crater Market",
    rewardXLM: 25,
  });
  const quest = posted.quest;
  console.log(`    quest ${quest.id} · escrow ${quest.escrowMode} · on-chain #${quest.onChainQuestId}`);
  if (quest.fallbackReason) console.log(`    note: ${quest.fallbackReason}`);
  tx("lock tx", quest, "lock");

  step(2, "Courier accepts and runs the delivery (scripted game run)");
  await call("POST", `/api/quests/${quest.id}/accept`, {});
  const runData = "route:Orbit Station>Crater Market|time:38s|score:640|stars:6|hits:1";
  console.log(`    runData: ${runData}`);

  step(2.5, "A forged run is rejected before any money moves");
  const forged = await call(
    "POST",
    `/api/quests/${quest.id}/complete`,
    { runData: "route:Orbit Station>Crater Market|time:35s|score:99999|stars:6|hits:1" },
    false,
  );
  console.log(`    rejected as expected: ${forged.data.error}`);
  if (forged.ok) throw new Error("forged runData was accepted");

  step(3, "Proof-of-delivery anchored, escrow releases to the courier");
  const { data: doneData } = await call("POST", `/api/quests/${quest.id}/complete`, { runData });
  const done = doneData.quest;
  console.log(`    proof hash: ${done.proofHash}`);
  tx("proof tx", done, "proof");
  tx("release tx", done, "release");
  if (done.status !== "completed") throw new Error("quest did not complete");

  step(4, "Second quest, 20s deadline, nobody delivers — sender refunds");
  const { data: posted2 } = await call("POST", "/api/quests", {
    title: "Deliver the comet parcel",
    from: "Orbit Station",
    to: "Crater Market",
    rewardXLM: 10,
    deadlineSeconds: 20,
  });
  const quest2 = posted2.quest;
  console.log(`    quest ${quest2.id} · on-chain #${quest2.onChainQuestId}`);
  tx("lock tx", quest2, "lock");
  {
    const early = await call("POST", `/api/quests/${quest2.id}/refund`, {}, false);
    console.log(`    early refund refused: ${early.data.error}`);
    const waitMs = quest2.deadline * 1000 - Date.now() + 8000; // ledger time lags wall clock a few seconds
    if (waitMs > 0) {
      console.log(`    waiting ${Math.ceil(waitMs / 1000)}s for the deadline…`);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  let refundedData;
  for (let attempt = 1; ; attempt++) {
    const res = await call("POST", `/api/quests/${quest2.id}/refund`, {}, false);
    if (res.ok) { refundedData = res.data; break; }
    if (attempt >= 6 || !/deadline/i.test(res.data.error || "")) {
      throw new Error(`refund failed: ${res.data.error}`);
    }
    console.log(`    ledger not past deadline yet, retrying in 5s (${attempt}/6)…`);
    await new Promise((r) => setTimeout(r, 5000));
  }
  tx("refund tx", refundedData.quest, "refund");
  if (refundedData.quest.status !== "refunded") throw new Error("refund did not complete");

  const { data: after } = await call("GET", "/api/state");
  console.log("\nFinal balances (testnet XLM):");
  for (const [role, a] of Object.entries(after.accounts)) {
    console.log(`  ${role}: ${a.balanceXLM}`);
  }
  console.log("\nDEMO OK — lock, proof, release and refund all settled on Stellar testnet.");
} finally {
  server.close();
}
