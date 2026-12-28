// Soroban escrow client for the deployed Orbit Courier contract.
//
// Contract (Stellar testnet, deployed 20 Dec 2026, see contracts/README.md):
//   create_quest(sender, token, reward, proof_hash, deadline) -> quest_id
//   submit_proof(courier, quest_id, proof)  -- SHA-256(proof) must match
//   refund(quest_id)                        -- sender, after deadline only
//   get_quest(quest_id)
//
// The quest board commits SHA-256(delivery code) at post time and only
// submits the code after the server has validated the courier's game run,
// so the contract — not the server — holds and releases the reward.
import * as StellarSdk from "@stellar/stellar-sdk";
import { PASSPHRASE } from "./stellar.mjs";

export const CONTRACT_ID =
  process.env.ORBIT_CONTRACT_ID ||
  "CCOPR7UJX3P4T3WB4NCDYLZDM5GMSEAJNQSHO7Z5YOPBMQHX5QLXHLZI";

const rpc = new StellarSdk.rpc.Server(
  process.env.ORBIT_RPC_URL || "https://soroban-testnet.stellar.org",
);
const contract = new StellarSdk.Contract(CONTRACT_ID);
const nativeTokenId = StellarSdk.Asset.native().contractId(PASSPHRASE);

const addr = (publicKey) => StellarSdk.Address.fromString(publicKey).toScVal();
export const xlmToStroops = (xlm) => BigInt(Math.round(Number(xlm) * 1e7));

async function invoke(signerKp, method, ...args) {
  const account = await rpc.getAccount(signerKp.publicKey());
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: "1000000",
    networkPassphrase: PASSPHRASE,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(120)
    .build();
  const prepared = await rpc.prepareTransaction(tx);
  prepared.sign(signerKp);
  const sent = await rpc.sendTransaction(prepared);
  if (sent.status === "ERROR") {
    throw new Error(`soroban ${method} rejected: ${JSON.stringify(sent.errorResult)}`);
  }
  for (let i = 0; i < 45; i++) {
    const got = await rpc.getTransaction(sent.hash);
    if (got.status === "SUCCESS") {
      return { hash: sent.hash, returnValue: got.returnValue };
    }
    if (got.status === "FAILED") throw new Error(`soroban ${method} failed on-chain: ${sent.hash}`);
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`soroban ${method} timed out waiting for ${sent.hash}`);
}

/** Lock `rewardXLM` in the contract. Returns { hash, onChainQuestId }. */
export async function createQuestOnChain(senderKp, rewardXLM, proofHashBytes, deadlineSec) {
  const { hash, returnValue } = await invoke(
    senderKp,
    "create_quest",
    addr(senderKp.publicKey()),
    addr(nativeTokenId),
    StellarSdk.nativeToScVal(xlmToStroops(rewardXLM), { type: "i128" }),
    StellarSdk.xdr.ScVal.scvBytes(proofHashBytes),
    StellarSdk.nativeToScVal(BigInt(deadlineSec), { type: "u64" }),
  );
  return { hash, onChainQuestId: Number(StellarSdk.scValToNative(returnValue)) };
}

/** Release the locked reward to the courier by revealing the delivery code. */
export async function submitProofOnChain(courierKp, onChainQuestId, proofText) {
  const { hash } = await invoke(
    courierKp,
    "submit_proof",
    addr(courierKp.publicKey()),
    StellarSdk.nativeToScVal(BigInt(onChainQuestId), { type: "u64" }),
    StellarSdk.xdr.ScVal.scvBytes(Buffer.from(proofText)),
  );
  return hash;
}

/** Sender reclaims the lock. The contract only allows this after the deadline. */
export async function refundOnChain(senderKp, onChainQuestId) {
  const { hash } = await invoke(
    senderKp,
    "refund",
    StellarSdk.nativeToScVal(BigInt(onChainQuestId), { type: "u64" }),
  );
  return hash;
}
