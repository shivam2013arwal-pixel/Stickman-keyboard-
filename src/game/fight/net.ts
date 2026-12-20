/* Thin typed wrapper over the existing backend/sockets.js protocol:
   6-digit rooms, quick matchmaking, server-authoritative HP, 60s rejoin,
   rematch. The FightScene consumes these events for remote reconciliation. */
import { io, type Socket } from "socket.io-client";

export interface RoomPlayer {
  index: number; name: string; fighter: string; hp: number;
  connected: boolean; x: number; y: number; facing: number; anim: string;
}
export interface RoomInfo {
  code: string; status: string; arena: string;
  winner: number | null; round: number; players: RoomPlayer[];
}
export interface JoinResult {
  code?: string; seat?: string; index?: number; matched?: boolean;
  room?: RoomInfo; error?: string; ok?: boolean;
}

type Cb = (r: JoinResult) => void;

export class NetClient {
  readonly socket: Socket;
  private lastState = 0;
  /** latest room snapshot (set by create/join/match/rejoin) */
  lastRoom?: RoomInfo;

  constructor(url?: string) {
    const base = url
      ?? (typeof window !== "undefined" ? window.location.origin : "");
    this.socket = io(base, {
      transports: ["websocket", "polling"],
      reconnection: true,
      autoConnect: true,
    });
  }

  on(event: string, cb: (...args: never[]) => void) {
    this.socket.on(event, cb as never);
    return () => this.socket.off(event, cb as never);
  }

  once(event: string, cb: (...args: never[]) => void) {
    this.socket.once(event, cb as never);
  }

  private req(ev: string, payload: Record<string, unknown>): Promise<JoinResult> {
    return new Promise((resolve) => {
      const t = setTimeout(() => resolve({ error: "Server timeout." }), 8000);
      this.socket.emit(ev, payload, (r: JoinResult) => {
        clearTimeout(t);
        const out = r ?? { error: "No response." };
        if (out.room) this.lastRoom = out.room;
        resolve(out);
      });
    });
  }

  connect(): Promise<void> {
    if (this.socket.connected) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("connect timeout")), 8000);
      this.socket.once("connect", () => { clearTimeout(t); resolve(); });
      this.socket.once("connect_error", (e: Error) => {
        clearTimeout(t); reject(e);
      });
    });
  }

  create(name: string, fighter: string, arena = "neon") {
    return this.req("room:create", { name, fighter, arena });
  }
  join(code: string, name: string, fighter: string) {
    return this.req("room:join", { code, name, fighter });
  }
  match(name: string, fighter: string, arena = "neon") {
    return this.req("room:match", { name, fighter, arena });
  }
  rejoin(code: string, seat: string) {
    return this.req("room:rejoin", { code, seat });
  }
  leave(code: string, seat: string) {
    this.socket.emit("room:leave", { code, seat });
  }

  /** Throttled to ~45 packets/sec like the server expects. */
  sendState(code: string, seat: string, s: {
    x: number; y: number; facing: number; anim: string;
  }) {
    const now = Date.now();
    if (now - this.lastState < 22) return;
    this.lastState = now;
    this.socket.emit("fight:state", { code, seat, ...s });
  }

  sendHit(code: string, seat: string, kind: string, dmg: number) {
    this.socket.emit("fight:hit", { code, seat, kind, dmg });
  }

  rematch(code: string, seat: string) {
    this.socket.emit("fight:rematch", { code, seat });
  }

  disconnect() {
    this.socket.disconnect();
  }
}
