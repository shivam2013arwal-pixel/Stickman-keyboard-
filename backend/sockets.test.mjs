/* Integration test for the real-time game server: two clients create/join,
   exchange state, land hits, finish a match, rematch, disconnect & rejoin. */
import { createRequire } from "module";
import { createServer } from "http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { io as connect } from "socket.io-client";

const require = createRequire(import.meta.url);
const { attachGameSockets } = require("./sockets.js");

let server;
let url;
let io;

const once = (sock, event, ms = 5000) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), ms);
    sock.once(event, (data) => { clearTimeout(t); resolve(data); });
  });

const ack = (sock, event, payload) =>
  new Promise((resolve, reject) => {
    sock.timeout(5000).emit(event, payload, (err, res) => (err ? reject(err) : resolve(res)));
  });

beforeAll(async () => {
  server = createServer();
  io = attachGameSockets(server);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  io.close();
  await new Promise((r) => server.close(r));
});

describe("game sockets", () => {
  it("full match flow: create/join -> state relay -> hits -> KO -> rematch", async () => {
    const a = connect(url, { transports: ["websocket"] });
    const b = connect(url, { transports: ["websocket"] });
    await Promise.all([once(a, "connect"), once(b, "connect")]);

    const created = await ack(a, "room:create", { name: "Alpha", fighter: "hero", arena: "neon" });
    expect(created.code).toMatch(/^\d{6}$/);
    expect(created.index).toBe(0);

    const joined = await ack(b, "room:join", { code: created.code, name: "Beta", fighter: "shadow" });
    expect(joined.ok).toBe(true);
    expect(joined.index).toBe(1);
    expect(joined.room.status).toBe("fighting");

    // state relay
    const statePromise = once(b, "opp:state");
    a.emit("fight:state", { code: created.code, seat: created.seat, x: 512, y: 552, facing: 1, anim: "punch" });
    const st = await statePromise;
    expect(st.x).toBe(512);
    expect(st.anim).toBe("punch");
    expect(st.index).toBe(0);

    // B lands 4 x 30 damage on A -> A dies -> winner is B (side index 1)
    const endA = once(a, "match:end");
    const endB = once(b, "match:end");
    const hits = [];
    a.on("opp:hit", (h) => hits.push(h));
    for (let i = 0; i < 4; i++) {
      b.emit("fight:hit", { code: created.code, seat: joined.seat, kind: "kick", dmg: 30 });
    }
    const [ea] = await Promise.all([endA, endB]);
    expect(ea.winner).toBe(1);
    expect(ea.hp).toEqual([0, 100]);
    expect(hits.length).toBeGreaterThanOrEqual(4);
    expect(hits[0].from).toBe(1);

    // rematch: both request -> reset
    const resetA = once(a, "match:reset");
    const resetB = once(b, "match:reset");
    a.emit("fight:rematch", { code: created.code, seat: created.seat });
    b.emit("fight:rematch", { code: created.code, seat: joined.seat });
    const [ra] = await Promise.all([resetA, resetB]);
    expect(ra.round).toBe(2);
    expect(ra.hp).toEqual([100, 100]);

    a.close();
    b.close();
  });

  it("rejects joining a missing room and a full room", async () => {
    const a = connect(url, { transports: ["websocket"] });
    const b = connect(url, { transports: ["websocket"] });
    await Promise.all([once(a, "connect"), once(b, "connect")]);

    const bad = await ack(b, "room:join", { code: "000000", name: "X" });
    expect(bad.error).toContain("Room not found");

    const created = await ack(a, "room:create", { name: "A" });
    await ack(b, "room:join", { code: created.code, name: "B" });
    const c = connect(url, { transports: ["websocket"] });
    await once(c, "connect");
    const full = await ack(c, "room:join", { code: created.code, name: "C" });
    expect(full.error).toContain("full");

    a.close(); b.close(); c.close();
  });

  it("matchmaking pairs two waiting players", async () => {
    const a = connect(url, { transports: ["websocket"] });
    const b = connect(url, { transports: ["websocket"] });
    await Promise.all([once(a, "connect"), once(b, "connect")]);

    const first = await ack(a, "room:match", { name: "Solo", fighter: "hero" });
    expect(first.matched).toBe(false);
    expect(first.index).toBe(0);

    const second = await ack(b, "room:match", { name: "Duo", fighter: "fire" });
    expect(second.matched).toBe(true);
    expect(second.code).toBe(first.code);
    expect(second.index).toBe(1);

    a.close(); b.close();
  });

  it("disconnect notifies the opponent; rejoin restores the seat", async () => {
    const a = connect(url, { transports: ["websocket"] });
    const b = connect(url, { transports: ["websocket"] });
    await Promise.all([once(a, "connect"), once(b, "connect")]);

    const created = await ack(a, "room:create", { name: "Stayer" });
    const joined = await ack(b, "room:join", { code: created.code, name: "Leaver" });

    const discPromise = once(a, "opp:disconnected");
    b.close();
    const disc = await discPromise;
    expect(disc.index).toBe(1);

    // same seat reconnects
    const b2 = connect(url, { transports: ["websocket"] });
    await once(b2, "connect");
    const rejoinPromise = once(a, "opp:reconnected");
    const rj = await ack(b2, "room:rejoin", { code: created.code, seat: joined.seat });
    expect(rj.ok).toBe(true);
    expect(rj.index).toBe(1);
    expect(rj.room.players[1].hp).toBe(100);
    const rec = await rejoinPromise;
    expect(rec.index).toBe(1);

    a.close(); b2.close();
  });

  it("rate-limits runaway state packets instead of crashing", async () => {
    const a = connect(url, { transports: ["websocket"] });
    const b = connect(url, { transports: ["websocket"] });
    await Promise.all([once(a, "connect"), once(b, "connect")]);
    const created = await ack(a, "room:create", { name: "Spam" });
    await ack(b, "room:join", { code: created.code, name: "Victim" });
    let received = 0;
    b.on("opp:state", () => received++);
    for (let i = 0; i < 400; i++) {
      a.emit("fight:state", { code: created.code, seat: created.seat, x: i, y: 552, facing: 1, anim: "idle" });
    }
    await new Promise((r) => setTimeout(r, 600));
    // MAX_STATE_RATE = 45/s per socket; allow small variance but 400 must not all land
    expect(received).toBeLessThan(200);
    expect(received).toBeGreaterThan(0);
    a.close(); b.close();
  });
});
