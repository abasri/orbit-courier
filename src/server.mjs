// Orbit Courier quest board server (no framework, Node http only).
//   npm start            -> http://localhost:3000
// API:
//   GET  /api/state                 demo accounts + balances
//   GET  /api/quests                list quests
//   POST /api/quests                {title, from, to, rewardXLM, deadlineSeconds?} -> locks escrow
//   POST /api/quests/:id/accept     courier claims quest
//   POST /api/quests/:id/complete   {runData?} -> proof anchor + release
//   POST /api/quests/:id/refund     sender reclaims locked reward
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { QuestBoard } from "./quest-board.mjs";

const board = new QuestBoard();
const publicDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const port = Number(process.env.PORT || 3000);

const json = (res, status, body) => {
  res.writeHead(status, {
    "content-type": "application/json",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  });
  res.end(JSON.stringify(body, null, 2));
};

const MAX_BODY_BYTES = 16 * 1024;
const readBody = (req) =>
  new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > MAX_BODY_BYTES) reject(new Error("request body too large"));
    });
    req.on("end", () => {
      try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new Error("invalid JSON body")); }
    });
    req.on("error", reject);
  });

export const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    // Liveness probe for hosted demos: answers without touching
    // Friendbot/testnet, so a cold instance reports healthy instantly.
    if (req.method === "GET" && url.pathname === "/healthz") {
      return json(res, 200, { ok: true, network: "testnet", escrowMode: board.mode, contractId: board.contractId });
    }
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      const html = await readFile(join(publicDir, "index.html"), "utf8");
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(html);
    }
    if (req.method === "GET" && url.pathname === "/game.js") {
      const js = await readFile(join(publicDir, "game.js"), "utf8");
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      return res.end(js);
    }
    if (req.method === "GET" && url.pathname === "/api/state") {
      return json(res, 200, { network: "testnet", escrowMode: board.mode, contractId: board.contractId, accounts: await board.accounts() });
    }
    if (req.method === "GET" && url.pathname === "/api/quests") {
      return json(res, 200, { quests: board.list() });
    }
    if (req.method === "POST" && url.pathname === "/api/quests") {
      return json(res, 201, { quest: await board.post(await readBody(req)) });
    }
    const action = url.pathname.match(/^\/api\/quests\/([^/]+)\/(accept|complete|refund)$/);
    if (req.method === "POST" && action) {
      const [, id, verb] = action;
      const body = await readBody(req);
      const quest =
        verb === "accept" ? await board.accept(id)
        : verb === "complete" ? await board.complete(id, body.runData || "delivered")
        : await board.refund(id);
      return json(res, 200, { quest });
    }
    return json(res, 404, { error: "not found" });
  } catch (e) {
    return json(res, 400, { error: e.message });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(port, () => console.log(`Orbit Courier quest board: http://localhost:${port} (Stellar testnet)`));
}

export default server;
