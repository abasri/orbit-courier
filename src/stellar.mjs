// Shared Stellar testnet helpers. Testnet only — no real funds.
// Demo keypairs are generated in-memory and never written to disk.
import { Keypair, Horizon, TransactionBuilder, Networks, Operation, Asset, Memo } from "@stellar/stellar-sdk";
import { createHash } from "node:crypto";

export const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
export const PASSPHRASE = Networks.TESTNET;
export const explorerTx = (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`;

export async function fundWithFriendbot(kp, label) {
  const res = await fetch(`https://friendbot.stellar.org?addr=${kp.publicKey()}`);
  if (!res.ok) throw new Error(`friendbot ${label}: HTTP ${res.status}`);
  return kp.publicKey();
}

export async function nativeBalance(publicKey) {
  const account = await horizon.loadAccount(publicKey);
  return account.balances.find((b) => b.asset_type === "native")?.balance ?? "0";
}

// One native payment with a text memo (max 28 bytes). Rebuilds the tx on
// retry so a stale sequence number never blocks a resubmission.
export async function pay(fromKp, toPublicKey, amount, memoText) {
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const account = await horizon.loadAccount(fromKp.publicKey());
      const tx = new TransactionBuilder(account, { fee: "100", networkPassphrase: PASSPHRASE })
        .addOperation(Operation.payment({ destination: toPublicKey, asset: Asset.native(), amount: String(amount) }))
        .addMemo(Memo.text(memoText.slice(0, 28)))
        .setTimeout(60)
        .build();
      tx.sign(fromKp);
      const result = await horizon.submitTransaction(tx);
      return result.hash;
    } catch (e) {
      lastError = e;
      if (attempt < 4) await new Promise((r) => setTimeout(r, 3000 * attempt));
    }
  }
  throw lastError;
}

export const proofHashFor = (questId, courierPublicKey, runData) =>
  createHash("sha256").update(`${questId}|${courierPublicKey}|${runData}`).digest("hex");

export { Keypair };
