// Orbit Courier quest board core.
//
// Two escrow modes (ESCROW_MODE env, default "soroban"):
//   soroban  reward is locked in the deployed Soroban escrow contract.
//            At post time the board commits SHA-256(delivery code) to the
//            contract; the code itself is only submitted (submit_proof)
//            after the courier's game run has been validated, and the
//            contract releases the XLM. Refund is enforced by the
//            contract after the quest deadline.
//   classic  fallback: reward sits in a demo escrow account and moves
//            with classic payments + text memos (lock:/proof:/release:).
//            Used when ESCROW_MODE=classic, or automatically if the
//            Soroban lock fails (the quest records why).
//
// Either way the courier's proof-of-delivery hash (SHA-256 of
// questId|courier|runData) is anchored on-chain with a classic payment
// memo before release, so the run itself is publicly auditable.
//
// Demo mode: sender / escrow / courier are fresh Friendbot-funded testnet
// accounts generated in-memory at startup. Testnet only, no real funds.
import { randomBytes, createHash } from "node:crypto";
import { Keypair, fundWithFriendbot, nativeBalance, pay, proofHashFor, explorerTx } from "./stellar.mjs";
import { CONTRACT_ID, createQuestOnChain, submitProofOnChain, refundOnChain } from "./soroban.mjs";

const round7 = (n) => Math.round(n * 1e7) / 1e7;
const sha256 = (text) => createHash("sha256").update(text).digest();

export class QuestBoard {
  constructor({ mode = process.env.ESCROW_MODE || "soroban" } = {}) {
    this.mode = mode === "classic" ? "classic" : "soroban";
    this.contractId = CONTRACT_ID;
    this.sender = Keypair.random();
    this.escrow = Keypair.random(); // classic-mode escrow + proof anchor target
    this.courier = Keypair.random();
    this.quests = new Map();
    this.ready = null;
  }

  init() {
    if (!this.ready) {
      this.ready = (async () => {
        await fundWithFriendbot(this.sender, "sender");
        await fundWithFriendbot(this.escrow, "escrow");
        await fundWithFriendbot(this.courier, "courier");
      })();
    }
    return this.ready;
  }

  async accounts() {
    await this.init();
    const view = async (kp) => ({ publicKey: kp.publicKey(), balanceXLM: await nativeBalance(kp.publicKey()) });
    return { sender: await view(this.sender), escrow: await view(this.escrow), courier: await view(this.courier) };
  }

  // Strip server-only fields (the delivery code) before anything leaves.
  #public(quest) {
    const { deliveryCode, ...rest } = quest;
    return rest;
  }

  list() {
    return [...this.quests.values()]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((q) => this.#public(q));
  }

  async post({ title, from, to, rewardXLM, deadlineSeconds }) {
    await this.init();
    const reward = round7(Number(rewardXLM));
    if (!title?.trim() || !from?.trim() || !to?.trim()) throw new Error("title, from and to are required");
    if (title.trim().length > 80 || from.trim().length > 40 || to.trim().length > 40) {
      throw new Error("title max 80 chars, from/to max 40 chars");
    }
    // Route names are embedded in the runData proof string, so the two
    // delimiter characters are not allowed inside them.
    if (/[|>]/.test(from) || /[|>]/.test(to)) throw new Error("from/to must not contain | or >");
    if (!Number.isFinite(reward) || reward <= 0 || reward > 1000) throw new Error("rewardXLM must be between 0 and 1000");
    const windowSec = deadlineSeconds === undefined ? 3600 : Number(deadlineSeconds);
    if (!Number.isFinite(windowSec) || windowSec < 15 || windowSec > 86400) {
      throw new Error("deadlineSeconds must be between 15 and 86400");
    }

    const id = "q" + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
    const deadline = Math.floor(Date.now() / 1000) + Math.floor(windowSec);
    // Recipient delivery code: only its hash goes on-chain at lock time.
    const deliveryCode = `orbit-delivery:${id}:${randomBytes(16).toString("hex")}`;

    let escrowMode = this.mode;
    let lockTx;
    let onChainQuestId = null;
    let fallbackReason = null;
    if (escrowMode === "soroban") {
      try {
        const locked = await createQuestOnChain(this.sender, reward, sha256(deliveryCode), deadline);
        lockTx = locked.hash;
        onChainQuestId = locked.onChainQuestId;
      } catch (e) {
        // Classic flow stays a working fallback, never a silent failure:
        // the quest itself records that it fell back and why.
        fallbackReason = `soroban lock failed, classic escrow used: ${e.message}`;
        escrowMode = "classic";
      }
    }
    if (escrowMode === "classic") {
      lockTx = await pay(this.sender, this.escrow.publicKey(), reward, `lock:${id}`);
    }

    const quest = {
      id,
      title: title.trim(),
      from: from.trim(),
      to: to.trim(),
      rewardXLM: reward,
      status: "open",
      escrowMode,
      contractId: escrowMode === "soroban" ? this.contractId : null,
      onChainQuestId,
      fallbackReason,
      deadline,
      sender: this.sender.publicKey(),
      escrow: escrowMode === "soroban" ? this.contractId : this.escrow.publicKey(),
      courier: null,
      run: null,
      runData: null,
      proofHash: null,
      deliveryCode,
      txs: { lock: lockTx, proof: null, release: null, refund: null },
      txLinks: { lock: explorerTx(lockTx) },
      createdAt: Date.now(),
      acceptedAt: null,
      completedAt: null,
    };
    this.quests.set(id, quest);
    return this.#public(quest);
  }

  #get(id) {
    const quest = this.quests.get(id);
    if (!quest) throw new Error(`quest not found: ${id}`);
    return quest;
  }

  async accept(id) {
    await this.init();
    const quest = this.#get(id);
    if (quest.status !== "open") throw new Error(`quest is ${quest.status}, not open`);
    quest.status = "accepted";
    quest.courier = this.courier.publicKey();
    quest.acceptedAt = Date.now();
    return this.#public(quest);
  }

  // runData comes from the playable delivery game:
  // route:<from>><to>|time:<sec>s|score:<n>|stars:<n>|hits:<n>
  // The server sanity-checks it, anchors its hash on-chain, then releases
  // escrow (contract submit_proof, or classic payment in fallback mode).
  async complete(id, runData) {
    await this.init();
    const quest = this.#get(id);
    if (quest.status !== "accepted") throw new Error(`quest is ${quest.status}, not accepted`);
    if (Math.floor(Date.now() / 1000) > quest.deadline) {
      throw new Error("quest deadline has passed; escrow can only be refunded now");
    }
    const run = parseRunData(runData, quest);
    const proofHash = proofHashFor(quest.id, this.courier.publicKey(), runData);
    const proofTx = await pay(this.courier, this.escrow.publicKey(), "0.0000001", `proof:${proofHash.slice(0, 21)}`);
    const releaseTx =
      quest.escrowMode === "soroban"
        ? await submitProofOnChain(this.courier, quest.onChainQuestId, quest.deliveryCode)
        : await pay(this.escrow, this.courier.publicKey(), quest.rewardXLM, `release:${quest.id}`);
    quest.status = "completed";
    quest.run = run;
    quest.runData = runData;
    quest.proofHash = proofHash;
    quest.txs.proof = proofTx;
    quest.txs.release = releaseTx;
    quest.txLinks.proof = explorerTx(proofTx);
    quest.txLinks.release = explorerTx(releaseTx);
    quest.completedAt = Date.now();
    return this.#public(quest);
  }

  async refund(id) {
    await this.init();
    const quest = this.#get(id);
    if (quest.status === "completed" || quest.status === "refunded") {
      throw new Error(`quest already ${quest.status}`);
    }
    let refundTx;
    if (quest.escrowMode === "soroban") {
      const now = Math.floor(Date.now() / 1000);
      if (now <= quest.deadline) {
        throw new Error(
          `contract refund unlocks after the quest deadline (${new Date(quest.deadline * 1000).toISOString()}); ` +
            `the courier still has ${quest.deadline - now}s to deliver`,
        );
      }
      try {
        refundTx = await refundOnChain(this.sender, quest.onChainQuestId);
      } catch (e) {
        // Contract error #5 = DeadlineNotReached (ledger time can lag
        // wall clock by a few seconds right after the deadline).
        if (/#5|DeadlineNotReached/.test(e.message)) {
          throw new Error("contract deadline not reached on-chain yet (ledger time lags a few seconds) — retry refund shortly");
        }
        throw e;
      }
    } else {
      if (Math.floor(Date.now() / 1000) <= quest.deadline) {
        throw new Error("refund unlocks after the quest deadline; the courier still has time to deliver");
      }
      refundTx = await pay(this.escrow, this.sender.publicKey(), quest.rewardXLM, `refund:${quest.id}`);
    }
    quest.status = "refunded";
    quest.txs.refund = refundTx;
    quest.txLinks.refund = explorerTx(refundTx);
    return this.#public(quest);
  }
}

export function parseRunData(runData, quest) {
  if (typeof runData !== "string") throw new Error("runData from a finished game run is required");
  const m = runData.match(/^route:(.+?)>(.+?)\|time:(\d+)s\|score:(\d+)\|stars:(\d+)\|hits:(\d+)$/);
  if (!m) throw new Error("runData format invalid: finish the delivery run in the game");
  const [, from, to, timeSec, score, stars, hits] = m;
  if (from !== quest.from || to !== quest.to) throw new Error("runData route does not match this quest");
  const run = { timeSec: Number(timeSec), score: Number(score), stars: Number(stars), hits: Number(hits) };
  // Bounds mirror the actual game (public/game.js): a winning run takes
  // ~35-45s, stars spawn at most ~30 times, score = 50/star + bonuses.
  if (run.timeSec < 25 || run.timeSec > 60) throw new Error("runData time out of range for a finished run");
  if (run.score > 2000 || run.stars > 30 || run.hits > 2) throw new Error("runData values out of range");
  if (run.score < run.stars * 50) throw new Error("runData score inconsistent with stars");
  // Exact score ceiling from public/game.js: 50/star + time bonus
  // (52 - finishTime) * 10 + 100 per remaining heart (3 - hits).
  // timeSec is rounded, so allow 15 points of rounding slack. A run
  // claiming more than the game can award is forged, even if every
  // individual field looks plausible.
  const scoreCeiling = run.stars * 50 + Math.max(0, 52 - run.timeSec) * 10 + (3 - run.hits) * 100 + 15;
  if (run.score > scoreCeiling) throw new Error("runData score exceeds what the game can award");
  return run;
}
