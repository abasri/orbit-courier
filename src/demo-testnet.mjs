// Orbit Courier — testnet proof-of-life demo.
// Creates three fresh TESTNET accounts (sender, escrow, courier), funds them
// via Friendbot, then runs one delivery-quest escrow cycle:
//   1. sender locks the quest reward in the escrow account (memo = quest id)
//   2. courier submits a proof-of-delivery hash (memo = proof hash prefix)
//   3. escrow releases the reward to the courier
// No real funds: Stellar testnet only. Secrets are generated in-memory and
// never written to disk; only public keys and tx hashes are printed.
import { Keypair, Horizon, TransactionBuilder, Networks, Operation, Asset, Memo } from "@stellar/stellar-sdk";
import { createHash } from "node:crypto";

const server = new Horizon.Server("https://horizon-testnet.stellar.org");
const PASSPHRASE = Networks.TESTNET;

async function fund(kp, label) {
  const res = await fetch(`https://friendbot.stellar.org?addr=${kp.publicKey()}`);
  if (!res.ok) throw new Error(`friendbot ${label}: HTTP ${res.status}`);
  console.log(`funded ${label}: ${kp.publicKey()}`);
}

async function pay(from, to, amount, memoText) {
  const account = await server.loadAccount(from.publicKey());
  const tx = new TransactionBuilder(account, { fee: "100", networkPassphrase: PASSPHRASE })
    .addOperation(Operation.payment({ destination: to.publicKey(), asset: Asset.native(), amount }))
    .addMemo(Memo.text(memoText.slice(0, 28)))
    .setTimeout(60)
    .build();
  tx.sign(from);
  let result;
  for (let attempt = 1; ; attempt++) {
    try { result = await server.submitTransaction(tx); break; }
    catch (e) { if (attempt >= 4) throw e; await new Promise((r) => setTimeout(r, 3000 * attempt)); }
  }
  console.log(`tx ${memoText}: ${result.hash}`);
  return result.hash;
}

const sender = Keypair.random();
const escrow = Keypair.random();
const courier = Keypair.random();

await fund(sender, "sender");
await fund(escrow, "escrow");
await fund(courier, "courier");

const questId = "quest-" + Date.now().toString(36);
const proof = createHash("sha256").update(questId + courier.publicKey() + "delivered").digest("hex");

const lockTx = await pay(sender, escrow, "25", `lock:${questId}`);
const proofTx = await pay(courier, escrow, "0.0000001", `proof:${proof.slice(0, 21)}`);
const releaseTx = await pay(escrow, courier, "25", `release:${questId}`);

const courierAccount = await server.loadAccount(courier.publicKey());
const balance = courierAccount.balances.find((b) => b.asset_type === "native").balance;
console.log(JSON.stringify({ questId, sender: sender.publicKey(), escrow: escrow.publicKey(), courier: courier.publicKey(), lockTx, proofTx, releaseTx, courierBalanceXLM: balance }, null, 2));
