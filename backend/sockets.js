/* Real-time game Socket.IO module — shared by the main server (server.js)
   and the standalone backend (backend/server.js).
   One port serves the web app AND the websocket game traffic, so the game
   works behind any reverse proxy / preview environment / Capacitor remote URL.

   Events (client -> server):
     room:create {name, fighter, arena}          -> cb {code, seat, index, room}
     room:join   {code, name, fighter}           -> cb {ok, seat, index, room} | {error}
     room:match  {name, fighter, arena}          -> cb {code, seat, index, matched, room}
     room:rejoin {code, seat}                    -> cb {ok, index, room} | {error}
     room:leave  {code, seat}
     fight:state {code, seat, x, y, facing, anim}     -> relayed  opp:state
     fight:hit   {code, seat, kind, dmg}              -> server-authoritative hp -> opp:hit + hp:update
     fight:rematch {code, seat}                       -> when both ready: match:reset

   Events (server -> client):
     opp:joined / opp:state / opp:hit / opp:disconnected / opp:reconnected
     hp:update {hp:[a,b]} / match:end {winner, hp} / match:reset {hp}
     error {message}
*/
const { Server } = require("socket.io");

const WAITING_TTL = 10 * 60 * 1000;   // idle waiting rooms are swept
const FIGHTING_TTL = 30 * 60 * 1000;  // abandoned fights are swept
const REJOIN_WINDOW = 60 * 1000;      // disconnected players may rejoin
const MIN_DMG = 3;
const MAX_DMG = 30;
const MAX_STATE_RATE = 45;            // max state packets/sec/socket (anti-spam)

function makeToken() {
  return require("crypto").randomBytes(9).toString("base64url");
}

function attachGameSockets(httpServer, opts = {}) {
  const io = opts.io || new Server(httpServer, { cors: { origin: "*" } });
  const rooms = new Map();   // code -> room
  const queue = [];          // codes of rooms waiting for a match
  const seats = new Map();   // seat token -> code
  const stateTicks = new Map(); // socket.id -> { t, n }

  function genCode() {
    let c;
    do { c = String(Math.floor(100000 + Math.random() * 900000)); } while (rooms.has(c));
    return c;
  }

  function makeRoom(arena) {
    const code = genCode();
    const room = {
      code,
      status: "waiting",
      arena: arena || "neon",
      winner: null,
      round: 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      rematch: [false, false],
      players: [],
    };
    rooms.set(code, room);
    return room;
  }

  function addPlayer(room, name, fighter) {
    const seat = makeToken();
    const player = {
      seat,
      name: name || "Fighter",
      fighter: fighter || "hero",
      hp: 100,
      connected: true,
      lastSeen: Date.now(),
      x: 0, y: 0, facing: 1, anim: "idle",
    };
    room.players.push(player);
    seats.set(seat, room.code);
    room.updatedAt = Date.now();
    return player;
  }

  function publicRoom(room) {
    return {
      code: room.code,
      status: room.status,
      arena: room.arena,
      winner: room.winner,
      round: room.round,
      players: room.players.map((p, i) => ({
        index: i, name: p.name, fighter: p.fighter, hp: p.hp,
        connected: p.connected, x: p.x, y: p.y, facing: p.facing, anim: p.anim,
      })),
    };
  }

  function otherIndex(idx) { return 1 - idx; }

  function cleanup() {
    const now = Date.now();
    for (const [code, room] of rooms) {
      const ttl = room.status === "waiting" ? WAITING_TTL : FIGHTING_TTL;
      const active = room.players.some((p) => p.connected);
      if (!active && now - room.updatedAt > Math.min(ttl, REJOIN_WINDOW)) {
        destroyRoom(code);
      } else if (now - room.updatedAt > ttl) {
        destroyRoom(code);
      }
    }
    for (const code of queue.slice()) {
      if (!rooms.has(code)) queue.splice(queue.indexOf(code), 1);
    }
  }

  function destroyRoom(code) {
    const room = rooms.get(code);
    if (!room) return;
    for (const p of room.players) seats.delete(p.seat);
    rooms.delete(code);
    const qi = queue.indexOf(code);
    if (qi >= 0) queue.splice(qi, 1);
  }

  function seatIndex(room, seat) {
    return room.players.findIndex((p) => p.seat === seat);
  }

  function roomOfSeat(seat) {
    const code = seats.get(seat);
    return code ? rooms.get(code) : null;
  }

  // rate limit fight:state relays
  function allowState(socket) {
    const now = Date.now();
    let tick = stateTicks.get(socket.id);
    if (!tick || now - tick.t > 1000) { tick = { t: now, n: 0 }; stateTicks.set(socket.id, tick); }
    tick.n++;
    return tick.n <= MAX_STATE_RATE;
  }

  io.on("connection", (socket) => {
    socket.on("room:create", ({ name, fighter, arena } = {}, cb) => {
      const room = makeRoom(arena);
      const p = addPlayer(room, name, fighter);
      socket.join(room.code);
      socket.data.code = room.code;
      socket.data.seat = p.seat;
      typeof cb === "function" && cb({ code: room.code, seat: p.seat, index: 0, room: publicRoom(room) });
    });

    socket.on("room:join", ({ code, name, fighter } = {}, cb) => {
      const room = rooms.get(String(code || "").trim());
      if (!room) return typeof cb === "function" && cb({ error: "Room not found. Check the 6-digit code." });
      if (room.players.length >= 2) return typeof cb === "function" && cb({ error: "Room is full." });
      const p = addPlayer(room, name, fighter);
      socket.join(room.code);
      socket.data.code = room.code;
      socket.data.seat = p.seat;
      room.status = "fighting";
      room.rematch = [false, false];
      room.updatedAt = Date.now();
      const idx = 1;
      socket.to(room.code).emit("opp:joined", { player: publicRoom(room).players[idx] });
      typeof cb === "function" && cb({ ok: true, seat: p.seat, index: idx, room: publicRoom(room) });
    });

    socket.on("room:match", ({ name, fighter, arena } = {}, cb) => {
      // pair with the earliest waiting room
      while (queue.length) {
        const code = queue.shift();
        const room = rooms.get(code);
        if (room && room.status === "waiting" && room.players.length === 1) {
          const p = addPlayer(room, name, fighter);
          socket.join(room.code);
          socket.data.code = room.code;
          socket.data.seat = p.seat;
          room.status = "fighting";
          room.updatedAt = Date.now();
          const idx = 1;
          socket.to(room.code).emit("opp:joined", { player: publicRoom(room).players[idx] });
          return typeof cb === "function" && cb({ code: room.code, seat: p.seat, index: idx, matched: true, room: publicRoom(room) });
        }
      }
      const room = makeRoom(arena);
      const p = addPlayer(room, name, fighter);
      socket.join(room.code);
      socket.data.code = room.code;
      socket.data.seat = p.seat;
      queue.push(room.code);
      typeof cb === "function" && cb({ code: room.code, seat: p.seat, index: 0, matched: false, room: publicRoom(room) });
    });

    socket.on("room:rejoin", ({ code, seat } = {}, cb) => {
      const room = rooms.get(String(code || "").trim());
      if (!room) return typeof cb === "function" && cb({ error: "Room no longer exists." });
      const idx = seatIndex(room, seat);
      if (idx < 0) return typeof cb === "function" && cb({ error: "Seat not found." });
      const p = room.players[idx];
      p.connected = true;
      p.lastSeen = Date.now();
      room.updatedAt = Date.now();
      socket.join(room.code);
      socket.data.code = room.code;
      socket.data.seat = seat;
      socket.to(room.code).emit("opp:reconnected", { index: idx });
      typeof cb === "function" && cb({ ok: true, index: idx, room: publicRoom(room) });
    });

    socket.on("room:leave", ({ code, seat } = {}) => {
      const room = rooms.get(String(code || "").trim());
      if (!room) return;
      const idx = seatIndex(room, seat);
      if (idx >= 0) {
        room.players[idx].connected = false;
        room.updatedAt = Date.now();
        socket.to(room.code).emit("opp:disconnected", { index: idx, left: true });
      }
      if (room.players.every((p) => !p.connected)) destroyRoom(room.code);
    });

    socket.on("fight:state", ({ code, seat, x, y, facing, anim } = {}) => {
      if (!allowState(socket)) return;
      const room = rooms.get(String(code || "").trim());
      if (!room) return;
      const idx = seatIndex(room, seat);
      if (idx < 0) return;
      const p = room.players[idx];
      p.x = x; p.y = y;
      if (facing === 1 || facing === -1) p.facing = facing;
      if (typeof anim === "string") p.anim = anim.slice(0, 24);
      p.lastSeen = Date.now();
      room.updatedAt = Date.now();
      socket.to(room.code).emit("opp:state", { index: idx, x, y, facing: p.facing, anim: p.anim });
    });

    socket.on("fight:hit", ({ code, seat, kind, dmg } = {}) => {
      const room = rooms.get(String(code || "").trim());
      if (!room || room.status !== "fighting") return;
      const idx = seatIndex(room, seat);
      if (idx < 0) return;
      const opp = room.players[otherIndex(idx)];
      if (!opp || !opp.connected) return;
      const d = Math.max(MIN_DMG, Math.min(MAX_DMG, Math.round(Number(dmg) || MIN_DMG)));
      opp.hp = Math.max(0, opp.hp - d);
      room.updatedAt = Date.now();
      const payload = { from: idx, kind: String(kind || "punch").slice(0, 24), dmg: d, hp: room.players.map((p) => p.hp) };
      io.to(room.code).emit("opp:hit", payload);
      if (opp.hp <= 0) {
        room.status = "finished";
        room.winner = idx;
        io.to(room.code).emit("match:end", { winner: idx, hp: room.players.map((p) => p.hp) });
      }
    });

    socket.on("fight:rematch", ({ code, seat } = {}) => {
      const room = rooms.get(String(code || "").trim());
      if (!room || room.status !== "finished") return;
      const idx = seatIndex(room, seat);
      if (idx < 0) return;
      room.rematch[idx] = true;
      if (room.rematch[0] && room.rematch[1]) {
        room.status = "fighting";
        room.winner = null;
        room.round += 1;
        room.rematch = [false, false];
        room.players.forEach((p) => { p.hp = 100; p.x = 0; p.y = 0; p.anim = "idle"; });
        room.updatedAt = Date.now();
        io.to(room.code).emit("match:reset", { round: room.round, hp: [100, 100] });
      }
    });

    socket.on("disconnect", () => {
      stateTicks.delete(socket.id);
      const code = socket.data.code;
      const seat = socket.data.seat;
      const room = code && rooms.get(code);
      if (!room || !seat) return;
      const idx = seatIndex(room, seat);
      if (idx >= 0 && room.players[idx].connected) {
        room.players[idx].connected = false;
        room.players[idx].lastSeen = Date.now();
        socket.to(code).emit("opp:disconnected", { index: idx });
      }
      room.updatedAt = Date.now();
      if (room.players.every((p) => !p.connected)) {
        // keep the room for the rejoin window, then sweep it
        setTimeout(() => {
          const r = rooms.get(code);
          if (r && r.players.every((p) => !p.connected)) destroyRoom(code);
        }, REJOIN_WINDOW).unref?.();
      }
    });
  });

  const sweeper = setInterval(cleanup, 30_000);
  sweeper.unref?.();
  io.gameSweeper = sweeper;

  return io;
}

module.exports = { attachGameSockets, _internals: { MIN_DMG, MAX_DMG } };
