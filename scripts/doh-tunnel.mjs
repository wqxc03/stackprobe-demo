// Optional verification helper for networks where local DNS resolves *.workers.dev
// to an unrelated, blocked address (DNS pollution). It is NOT part of the deployed app.
//
// It listens on 127.0.0.1 only, resolves one configured hostname using Cloudflare DoH,
// then sends an upstream HTTP CONNECT to the real edge IP through an existing local
// proxy. This lets curl/Playwright/Node fetch verify the genuine workers.dev TLS endpoint.
//
// Usage (with Node 26):
//   UPSTREAM_PROXY=127.0.0.1:7897 TARGET_HOST=stackprobe-demo.stackprobe.workers.dev \
//     node scripts/doh-tunnel.mjs
// Then use http://127.0.0.1:8788 as the HTTP(S) proxy for verification commands.
import dns from "node:dns/promises";
import http from "node:http";
import net from "node:net";
import { once } from "node:events";

const listenHost = "127.0.0.1";
const listenPort = Number(process.env.TUNNEL_PORT || 8788);
const targetHost = process.env.TARGET_HOST || "stackprobe-demo.stackprobe.workers.dev";
const [upstreamHost, upstreamPortRaw] = (process.env.UPSTREAM_PROXY || "127.0.0.1:7897").split(":");
const upstreamPort = Number(upstreamPortRaw || 7897);
const dohUrl = process.env.DOH_URL || "https://cloudflare-dns.com/dns-query";

async function resolveRealIp() {
  const response = await fetch(`${dohUrl}?name=${encodeURIComponent(targetHost)}&type=A`, {
    headers: { accept: "application/dns-json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`DoH HTTP ${response.status}`);
  }
  const body = await response.json();
  const answers = (body.Answer || []).filter((answer) => answer.type === 1).map((answer) => answer.data);
  if (answers.length === 0) {
    // Fall back to the OS resolver only if DoH did not answer; it may be polluted.
    const fallback = await dns.resolve4(targetHost);
    if (fallback.length === 0) throw new Error("No A record for target");
    return fallback[0];
  }
  return answers[0];
}

function connectUpstream(ip, port) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(upstreamPort, upstreamHost);
    let buffered = Buffer.alloc(0);
    const cleanup = () => {
      socket.off("data", onData);
      socket.off("error", onError);
      socket.off("close", onClose);
    };
    const onError = (error) => {
      cleanup();
      reject(error);
    };
    const onClose = () => {
      cleanup();
      reject(new Error("Upstream proxy closed before CONNECT response"));
    };
    const onData = (chunk) => {
      buffered = Buffer.concat([buffered, chunk]);
      const end = buffered.indexOf("\r\n\r\n");
      if (end < 0) return;
      const header = buffered.subarray(0, end).toString("latin1");
      const rest = buffered.subarray(end + 4);
      cleanup();
      if (!/^HTTP\/1\.[01] 200\b/.test(header.split("\r\n", 1)[0] || "")) {
        socket.destroy();
        reject(new Error(`Upstream CONNECT was rejected: ${header.split("\r\n", 1)[0]}`));
        return;
      }
      if (rest.length > 0) {
        socket.unshift(rest);
      }
      resolve(socket);
    };
    socket.once("connect", () => {
      socket.write(
        `CONNECT ${ip}:${port} HTTP/1.1\r\nHost: ${ip}:${port}\r\nProxy-Connection: Keep-Alive\r\n\r\n`,
      );
    });
    socket.on("data", onData);
    socket.once("error", onError);
    socket.once("close", onClose);
  });
}

const server = http.createServer((_request, response) => {
  response.writeHead(405, { "content-type": "text/plain" });
  response.end("CONNECT only\n");
});

server.on("connect", async (request, clientSocket, head) => {
  const [host, portRaw] = (request.url || "").split(":");
  const port = Number(portRaw || 443);
  if (host !== targetHost || port !== 443) {
    clientSocket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    return;
  }

  clientSocket.on("error", () => undefined);
  try {
    const ip = await resolveRealIp();
    const upstream = await connectUpstream(ip, port);
    upstream.on("error", () => clientSocket.destroy());
    clientSocket.on("close", () => upstream.destroy());
    upstream.on("close", () => clientSocket.destroy());
    clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    if (head.length > 0) {
      upstream.write(head);
    }
    upstream.pipe(clientSocket);
    clientSocket.pipe(upstream);
  } catch (error) {
    if (!clientSocket.destroyed) {
      clientSocket.end(`HTTP/1.1 502 Bad Gateway\r\n\r\n${error instanceof Error ? error.message : "tunnel error"}`);
    }
  }
});

await once(server.listen(listenPort, listenHost), "listening");
console.log(`DoH CONNECT tunnel listening on http://${listenHost}:${listenPort} -> ${targetHost} (DoH-resolved IP via ${upstreamHost}:${upstreamPort})`);
