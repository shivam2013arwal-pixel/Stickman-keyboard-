/* REST API for the typing-fighter lobby (/api/rooms, /api/health).
   Served by server.js (custom Next + Socket.IO server) so the Next app
   itself stays free of route handlers — required because the Capacitor
   APK build uses `output: "export"`, which cannot host route handlers. */

const { URL } = require("url");

/* ---------- in-memory room store (single process) ---------- */
const rooms = (globalThis.__rooms ??= new Map());
const queue = (globalThis.__queue ??= []);

function genCode() {
  let c;
  do {
    c = String(Math.floor(100000 + Math.random() * 900000));
  } while (rooms.has(c));
  return c;
}

function json(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    return {};
  }
}

async function handleRooms(req, res) {
  if (req.method === "GET") {
    return json(res, 200, {
      rooms: [...rooms.values()].map((r) => ({ code: r.code, status: r.status, players: r.players.length })),
    });
  }
  if (req.method !== "POST") return json(res, 405, { error: "Method not allowed" });

  const body = await readBody(req);
  const { action, name, fighter, arena } = body;

  if (action === "create") {
    const code = genCode();
    const room = {
      code,
      status: "waiting",
      createdAt: Date.now(),
      players: [{ name: name || "Player 1", fighter: fighter || "hero", hp: 100, connected: true, lastSeen: Date.now() }],
      arena: arena || "neon",
      winner: null, // side INDEX of the winner (0 | 1)
      log: [],
    };
    rooms.set(code, room);
    return json(res, 200, { code, room });
  }

  if (action === "join") {
    const code = String(body.code || "").trim();
    const room = rooms.get(code);
    if (!room) return json(res, 404, { error: "Room not found. Check the 6-digit code." });
    if (room.players.length >= 2) return json(res, 400, { error: "Room is full." });
    room.players.push({ name: name || "Player 2", fighter: fighter || "shadow", hp: 100, connected: true, lastSeen: Date.now() });
    room.status = "fighting";
    return json(res, 200, { code, room });
  }

  if (action === "match") {
    const waiting = queue.find((c) => rooms.get(c)?.status === "waiting");
    if (waiting) {
      const room = rooms.get(waiting);
      queue.splice(queue.indexOf(waiting), 1);
      room.players.push({ name: name || "Player 2", fighter: fighter || "shadow", hp: 100, connected: true, lastSeen: Date.now() });
      room.status = "fighting";
      return json(res, 200, { code: waiting, room, matched: true });
    }
    const code = genCode();
    const room = {
      code,
      status: "waiting",
      createdAt: Date.now(),
      players: [{ name: name || "Player 1", fighter: fighter || "hero", hp: 100, connected: true, lastSeen: Date.now() }],
      arena: arena || "neon",
      winner: null,
      log: [],
    };
    rooms.set(code, room);
    queue.push(code);
    return json(res, 200, { code, room, matched: false, searching: true });
  }

  if (action === "poll") {
    const code = String(body.code || "");
    const room = rooms.get(code);
    if (!room) return json(res, 404, { error: "Room gone" });
    return json(res, 200, { room });
  }

  if (action === "attack") {
    const code = String(body.code || "");
    const room = rooms.get(code);
    if (!room) return json(res, 404, { error: "Room gone" });
    const idx = Number(body.playerIndex ?? 0);
    const dmg = Math.max(1, Math.min(35, Number(body.damage || 8)));
    const opp = 1 - idx;
    if (room.players[opp]) {
      room.players[opp].hp = Math.max(0, room.players[opp].hp - dmg);
      room.log.push({ from: idx, dmg, kind: body.kind || "punch", at: Date.now() });
      // winner by SIDE INDEX (name compare breaks on duplicate names)
      if (room.players[opp].hp <= 0) {
        room.winner = idx;
        room.status = "finished";
      }
    }
    return json(res, 200, { room });
  }

  if (action === "leave") {
    const code = String(body.code || "");
    rooms.delete(code);
    const qi = queue.indexOf(code);
    if (qi >= 0) queue.splice(qi, 1);
    return json(res, 200, { ok: true });
  }

  return json(res, 400, { error: "Unknown action" });
}

/* ---------- health: light node-side check (no TS imports) ---------- */
async function handleHealth(req, res) {
  const t0 = Date.now();
  if (process.env.DATABASE_URL) {
    try {
      const { Client } = require("pg");
      const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3000 });
      await client.connect();
      await client.query("select 1");
      await client.end();
      return json(res, 200, { ok: true, db: true, latency: `${Date.now() - t0}ms` });
    } catch (e) {
      return json(res, 500, { ok: false, db: false, error: String(e && e.message || e) });
    }
  }
  return json(res, 200, { ok: true, db: false, note: "DATABASE_URL not set — skipping DB check" });
}

/* ---------- dispatcher used by server.js ---------- */
function handler(req, res) {
  const path = new URL(req.url, "http://localhost").pathname;
  if (path === "/api/rooms") return handleRooms(req, res);
  if (path === "/api/health") return handleHealth(req, res);
  json(res, 404, { error: "Not found" });
}

module.exports = { handler, rooms, queue };
