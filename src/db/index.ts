import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

/* Lazy connection: nothing touches the database until an API route calls
   getDb(). This lets `next build` (and any page render) succeed without
   DATABASE_URL — the game itself is fully functional without Postgres. */
let _db: ReturnType<typeof drizzle<typeof schema>> | null = null;

export function getDb() {
  if (!_db) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error("DATABASE_URL is not set — configure it to use room persistence APIs.");
    }
    _db = drizzle(url, { schema });
  }
  return _db;
}
