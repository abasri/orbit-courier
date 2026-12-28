// Deploy the Soroban escrow contract to testnet and run one full quest:
// create_quest (lock 25 XLM) -> submit_proof (game run data) -> release.
// Testnet only, fresh Friendbot accounts, keys in memory only.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import * as StellarSdk from "@stellar/stellar-sdk";

const RPC = "https://soroban-testnet.stellar.org";
const PASSPHRASE = StellarSdk.Networks.TESTNET;
const server = new StellarSdk.rpc.Server(RPC);
const horizon = new StellarSdk.Horizon.Server("https://horizon-testnet.stellar.org");

async function funded() {
  const kp = StellarSdk.Keypair.random();
  const r = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`);
  if (!r.ok) throw new Error("friendbot failed");
  return kp;
}

async function send(tx, kp) {
  tx.sign(kp);
  const sent = await server.sendTransaction(tx);
  if (sent.status === "ERROR") throw new Error(JSON.stringify(sent.errorResult));
  for (let i = 0; i < 30; i++) {
    const got = await server.getTransaction(sent.hash);
    if (got.status === "SUCCESS") return { hash: sent.hash, result: got.returnValue };
    if (got.status === "FAILED") throw new Error("tx failed " + sent.hash);
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("tx timeout " + sent.hash);
}

async function build(kp, op) {
  const account = await server.getAccount(kp.publicKey());
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: "1000000",
    networkPassphrase: PASSPHRASE,
  })
    .addOperation(op)
    .setTimeout(120)
    .build();
  return server.prepareTransaction(tx);
}

const sender = await funded();
const courier = await funded();
console.log("sender", sender.publicKey());
console.log("courier", courier.publicKey());

const wasm = readFileSync(
  new URL("./escrow/target/wasm32v1-none/release/orbit_courier_escrow.wasm", import.meta.url),
);
const uploadTx = await build(
  sender,
  StellarSdk.Operation.uploadContractWasm({ wasm }),
);
const uploaded = await send(uploadTx, sender);
const wasmHash = StellarSdk.scValToNative(uploaded.result);
console.log("wasm upload tx", uploaded.hash);

const createTx = await build(
  sender,
  StellarSdk.Operation.createCustomContract({
    address: StellarSdk.Address.fromString(sender.publicKey()),
    wasmHash,
  }),
);
const created = await send(createTx, sender);
const contractId = StellarSdk.Address.fromScVal(created.result).toString();
console.log("contractId", contractId);
console.log("deploy tx", created.hash);

const contract = new StellarSdk.Contract(contractId);
const xlm = StellarSdk.Asset.native().contractId(PASSPHRASE);
const runData = "route:Orbit Station>Crater Market|time:35s|score:867|stars:6|hits:1";
const proofHash = createHash("sha256").update(runData).digest();
const deadline = Math.floor(Date.now() / 1000) + 3600;

const questTx = await build(
  sender,
  contract.call(
    "create_quest",
    StellarSdk.Address.fromString(sender.publicKey()).toScVal(),
    StellarSdk.Address.fromString(xlm).toScVal(),
    StellarSdk.nativeToScVal(250_000_000n, { type: "i128" }),
    StellarSdk.xdr.ScVal.scvBytes(proofHash),
    StellarSdk.nativeToScVal(BigInt(deadline), { type: "u64" }),
  ),
);
const quest = await send(questTx, sender);
const questId = StellarSdk.scValToNative(quest.result);
console.log("create_quest tx", quest.hash, "questId", questId.toString());

const proofTx = await build(
  courier,
  contract.call(
    "submit_proof",
    StellarSdk.Address.fromString(courier.publicKey()).toScVal(),
    StellarSdk.nativeToScVal(BigInt(questId), { type: "u64" }),
    StellarSdk.xdr.ScVal.scvBytes(Buffer.from(runData)),
  ),
);
const proof = await send(proofTx, courier);
console.log("submit_proof tx", proof.hash);

for (const [name, kp] of [["sender", sender], ["courier", courier]]) {
  const acct = await horizon.loadAccount(kp.publicKey());
  const bal = acct.balances.find((b) => b.asset_type === "native");
  console.log(name, "balance", bal.balance, "XLM");
}
console.log("SOROBAN E2E OK");
