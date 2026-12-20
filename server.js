/* Custom server: Next.js request handler + Socket.IO on ONE port.
   Single-port design means the game works behind any reverse proxy
   (preview environments, Capacitor remote URL, free-tier hosts). */
const { createServer } = require("http");
const next = require("next");

const dev = process.env.NODE_ENV !== "production";
const port = parseInt(process.env.PORT || "3000", 10);
const app = next({ dev });
const handle = app.getRequestHandler();

async function main() {
  await app.prepare();

  // REST lobby API is served here (not by Next route handlers) because the
  // Capacitor APK build uses `output: "export"`, which cannot host them.
  const api = require("./backend/rest-api");
  const server = createServer((req, res) => {
    if (req.url.startsWith("/api/")) return api.handler(req, res);
    return handle(req, res);
  });

  // Socket.IO attached lazily so the game server module can be swapped/tested
  const { attachGameSockets } = require("./backend/sockets");
  attachGameSockets(server);

  server.listen(port, "0.0.0.0", () => {
    console.log(`> Ready on http://0.0.0.0:${port} (${dev ? "dev" : "prod"})`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
