// Orbit Courier delivery-run mini-game.
// The courier auto-flies right across 3 lanes; dodge asteroids, grab stars,
// reach the destination before the timer ends. A finished run produces the
// runData string whose hash becomes the on-chain proof-of-delivery.
// Controls: ArrowUp/ArrowDown or W/S, on-screen buttons, swipe up/down.
(function () {
  const W = 720, H = 360, LANES = [80, 180, 280], RUN_SECONDS = 40;
  let cv, ctx, quest, onFinish, raf, state;

  function reset() {
    state = {
      lane: 1, y: LANES[1], dist: 0, speed: 3.2, t: 0,
      hearts: 3, stars: 0, hits: 0, score: 0,
      obstacles: [], pickups: [], spawnIn: 50, starIn: 90,
      invuln: 0, done: false, won: false,
    };
  }

  function move(dir) {
    if (!state || state.done) return;
    state.lane = Math.max(0, Math.min(2, state.lane + dir));
  }

  function spawn() {
    if (--state.spawnIn <= 0) {
      state.obstacles.push({ x: W + 40, lane: Math.floor(Math.random() * 3), r: 22 + Math.random() * 14 });
      state.spawnIn = 85 + Math.random() * 75;
    }
    if (--state.starIn <= 0) {
      state.pickups.push({ x: W + 40, lane: Math.floor(Math.random() * 3) });
      state.starIn = 80 + Math.random() * 90;
    }
  }

  function step() {
    const s = state;
    s.t += 1 / 60;
    s.speed = 3.4 + s.dist / 6000;
    s.dist += s.speed;
    s.y += (LANES[s.lane] - s.y) * 0.18;
    if (s.invuln > 0) s.invuln--;
    spawn();
    for (const o of s.obstacles) o.x -= s.speed * 2.1;
    for (const p of s.pickups) p.x -= s.speed * 2.1;
    s.obstacles = s.obstacles.filter((o) => o.x > -60);
    s.pickups = s.pickups.filter((p) => p.x > -60);
    const cx = 110;
    for (const o of s.obstacles) {
      if (!o.hit && Math.abs(o.x - cx) < o.r + 18 && Math.abs(LANES[o.lane] - s.y) < 34) {
        o.hit = true;
        if (s.invuln === 0) { s.hearts--; s.hits++; s.invuln = 130; }
      }
    }
    for (const p of s.pickups) {
      if (!p.got && Math.abs(p.x - cx) < 34 && Math.abs(LANES[p.lane] - s.y) < 42) {
        p.got = true; s.stars++; s.score += 50;
      }
    }
    s.pickups = s.pickups.filter((p) => !p.got);
    const goal = RUN_SECONDS * 60 * 3.6;
    if (s.dist >= goal) finish(true);
    else if (s.hearts <= 0 || s.t >= RUN_SECONDS + 12) finish(false);
  }

  function draw() {
    const s = state;
    ctx.fillStyle = "#0b1020"; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 70; i++) {
      const x = (i * 137 - s.dist * (0.4 + (i % 5) * 0.25)) % W;
      ctx.globalAlpha = 0.35 + (i % 4) * 0.15;
      ctx.fillRect(x < 0 ? x + W : x, (i * 89) % H, 2, 2);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#26325a"; ctx.setLineDash([10, 14]);
    for (const y of LANES) { ctx.beginPath(); ctx.moveTo(0, y + 34); ctx.lineTo(W, y + 34); ctx.stroke(); }
    ctx.setLineDash([]);
    // Highlight the courier's target lane so movement reads clearly.
    ctx.fillStyle = "rgba(255,176,32,.07)";
    ctx.fillRect(0, LANES[s.lane] - 34, W, 68);
    // Destination marker slides in over the final stretch.
    const goalDist = RUN_SECONDS * 60 * 3.6;
    if (s.dist > goalDist * 0.88) {
      const fx = W - ((s.dist - goalDist * 0.88) / (goalDist * 0.12)) * (W - 170);
      ctx.font = "40px serif"; ctx.textAlign = "center";
      ctx.fillText("🏁", fx, LANES[1] - 52);
      ctx.fillStyle = "#9aa7c7"; ctx.font = "13px system-ui";
      ctx.fillText(quest.to, fx, LANES[1] - 82);
    }
    ctx.font = "34px serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const p of s.pickups) ctx.fillText("⭐", p.x, LANES[p.lane]);
    for (const o of s.obstacles) { ctx.font = `${o.r * 1.7}px serif`; ctx.fillText("☄️", o.x, LANES[o.lane]); }
    ctx.font = "44px serif";
    if (!(s.invuln > 0 && Math.floor(s.t * 10) % 2)) ctx.fillText("🐱", 110, s.y);
    ctx.font = "26px serif"; ctx.fillText("📦", 146, s.y + 16);
    const goal = RUN_SECONDS * 60 * 3.6;
    const pct = Math.min(100, Math.round((s.dist / goal) * 100));
    ctx.fillStyle = "#151c33"; ctx.fillRect(16, 14, W - 32, 14);
    ctx.fillStyle = "#ffb020"; ctx.fillRect(16, 14, ((W - 32) * pct) / 100, 14);
    ctx.fillStyle = "#e8ecf8"; ctx.font = "bold 16px system-ui"; ctx.textAlign = "left";
    ctx.fillText(`${quest.from} → ${quest.to}   ${pct}%`, 16, 48);
    ctx.textAlign = "right";
    ctx.fillText(`${"❤️".repeat(Math.max(0, s.hearts))}  ⭐ ${s.stars}  ⏱ ${s.t.toFixed(0)}s`, W - 16, 48);
    if (s.done) {
      ctx.fillStyle = "rgba(11,16,32,.82)"; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#e8ecf8"; ctx.font = "bold 34px system-ui"; ctx.textAlign = "center";
      ctx.fillText(s.won ? "📦 Delivered!" : "💥 Run failed", W / 2, H / 2 - 24);
      ctx.font = "18px system-ui";
      ctx.fillText(s.won ? `Score ${s.score} · ⭐ ${s.stars} · ⏱ ${s.t.toFixed(0)}s — anchoring proof…`
                         : "The parcel did not arrive. Try the run again.", W / 2, H / 2 + 16);
    }
  }

  function loop() {
    if (!state.done) step();
    draw();
    if (!state.done) raf = requestAnimationFrame(loop);
  }

  function finish(won) {
    const s = state;
    s.done = true; s.won = won;
    s.score += won ? Math.max(0, Math.round((RUN_SECONDS + 12 - s.t) * 10)) + s.hearts * 100 : 0;
    draw();
    const runData = `route:${quest.from}>${quest.to}|time:${Math.round(s.t)}s|score:${s.score}|stars:${s.stars}|hits:${s.hits}`;
    setTimeout(() => onFinish(won, runData, { ...s }), won ? 900 : 400);
  }

  window.OrbitGame = {
    start(canvas, questObj, finishCb) {
      cv = canvas; ctx = cv.getContext("2d");
      quest = questObj; onFinish = finishCb;
      cancelAnimationFrame(raf);
      reset(); loop();
    },
    move,
    get state() { return state; },
    stop() { cancelAnimationFrame(raf); },
  };

  document.addEventListener("keydown", (e) => {
    if (!state || state.done) return;
    if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") { move(-1); e.preventDefault(); }
    if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") { move(1); e.preventDefault(); }
  });
  let touchY = null;
  document.addEventListener("touchstart", (e) => { touchY = e.touches[0].clientY; }, { passive: true });
  document.addEventListener("touchend", (e) => {
    if (touchY === null || !state || state.done) return;
    const dy = e.changedTouches[0].clientY - touchY;
    if (Math.abs(dy) > 24) move(dy > 0 ? 1 : -1);
    touchY = null;
  }, { passive: true });
})();
