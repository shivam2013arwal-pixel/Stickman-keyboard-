// Standalone Socket.IO multiplayer backend (optional — the Next.js app also has built-in /api/rooms)
// Deploy: npm i socket.io express && node backend/server.js  (PORT env, default 3001)
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const rooms = new Map(); // code -> { players: Map(socketId->player), status }
const queue = [];

function genCode() {
  let c;
  do { c = String(Math.floor(100000 + Math.random() * 900000)); } while (rooms.has(c));
  return c;
}

io.on("connection", (socket) => {
  socket.on("createRoom", ({ name, fighter }) => {
    const code = genCode();
    rooms.set(code, { status: "waiting", players: new Map([[socket.id, { name, fighter, hp: 100 }]]), log: [] });
    socket.join(code);
    socket.emit("roomCreated", { code });
  });

  socket.on("joinRoom", ({ code, name, fighter }) => {
    const room = rooms.get(code);
    if (!room) return socket.emit("error", { message: "Room not found" });
    if (room.players.size >= 2) return socket.emit("error", { message: "Room full" });
    room.players.set(socket.id, { name, fighter, hp: 100 });
    room.status = "fighting";
    socket.join(code);
    io.to(code).emit("matchStart", { players: [...room.players.values()] });
  });

  socket.on("randomMatch", ({ name, fighter }) => {
    const waitingCode = queue.find((c) => rooms.get(c)?.status === "waiting");
    if (waitingCode) {
      queue.splice(queue.indexOf(waitingCode), 1);
      const room = rooms.get(waitingCode);
      room.players.set(socket.id, { name, fighter, hp: 100 });
      room.status = "fighting";
      socket.join(waitingCode);
      io.to(waitingCode).emit("matchStart", { players: [...room.players.values()] });
    } else {
      const code = genCode();
      rooms.set(code, { status: "waiting", players: new Map([[socket.id, { name, fighter, hp: 100 }]]), log: [] });
      queue.push(code);
      socket.join(code);
      socket.emit("searching", { code });
    }
  });

  socket.on("attack", ({ code, damage, kind }) => {
    const room = rooms.get(code);
    if (!room) return;
    // server-authoritative: apply damage to opponent
    for (const [id, p] of room.players) {
      if (id !== socket.id) {
        p.hp = Math.max(0, p.hp - Math.min(25, damage));
        io.to(code).emit("healthSync", { players: [...room.players.values()], lastAttack: { from: socket.id, damage, kind } });
        if (p.hp <= 0) io.to(code).emit("matchEnd", { winner: room.players.get(socket.id)?.name });
      }
    }
  });

  socket.on("disconnect", () => {
    for (const [code, room] of rooms) {
      if (room.players.has(socket.id)) {
        room.players.delete(socket.id);
        io.to(code).emit("opponentDisconnected", {});
        if (room.players.size === 0) rooms.delete(code);
      }
    }
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => console.log(`Stickman Keyboard Fighter Socket.IO server on :${PORT}`));
