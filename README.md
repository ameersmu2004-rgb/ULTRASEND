# ULTRASEND

**Your files. Your devices. Directly.**

Browser-to-browser large file transfer built on WebRTC DataChannels (SCTP over DTLS), an ephemeral WebSocket signaling server, streaming `Blob.slice()` chunking with `bufferedAmount` backpressure, direct-to-disk receiving (File System Access API / OPFS), and constant-memory incremental SHA-256 verification.

## Architecture

- **`server.ts`** — Express HTTP server + `ws` WebSocket signaling server (`/ws`) on the same port (`3000`). Serves `/api/health` and `/api/ice-config`.
- **`server/signaling.ts`** — Ephemeral 6-digit pairing rooms (15-min default TTL), strict 2-peer isolation, failed-join rate limiting, reconnect tokens, and explicit rejection of binary payloads so file contents never touch the backend.
- **`server/iceConfig.ts`** — Serves STUN servers and, when `TURN_URLS` + `TURN_SECRET` are configured server-side, mints short-lived HMAC-SHA1 TURN credentials (coturn REST format) without exposing secrets to the browser.
- **`src/webrtc/`** — `RTCPeerConnection` negotiation with glare protection, ICE restart, dual DataChannels (`ultrasend-control` JSON + `ultrasend-data` binary `arraybuffer`), and privacy-preserving `getStats()` diagnostics (direct vs relayed route, RTT, cipher, buffer).
- **`src/transfer-engine/`** — Streaming chunk transmitter (`Blob.slice()`), adaptive chunk sizing, `bufferedAmountLowThreshold` flow control, streaming disk writers (`FileSystemWritableFileStream`, OPFS, warned Blob fallback), pause/resume/cancel/retry, and recovery metadata tracking.
- **`src/workers/hash.worker.ts` + `src/utils/sha256.ts`** — Pure FIPS 180-4 incremental SHA-256 hasher running in O(1) memory off the main thread.
- **`src/utils/protocol.ts`** — Compact 16-byte binary framing protocol (zero Base64 overhead).

## Development & Tests

```bash
npm install
npm run dev      # Starts Express + WebSocket signaling + Vite middleware on http://localhost:3000
npm test         # Runs node:test suites (signaling, ICE config, binary protocol, incremental SHA-256, formatting)
npm run build    # Builds production frontend + PWA service worker into dist/
npm start        # Runs production Express + WebSocket server serving dist/
```

## Environment Variables (Server-Side Only)

Copy `.env.example` to `.env`:

- `STUN_URLS` — Comma-separated STUN URLs (defaults to public Google STUN servers).
- `TURN_URLS` — Comma-separated `turn:` / `turns:` URLs for fallback across strict symmetric NATs.
- `TURN_SECRET` — Shared secret matching `static-auth-secret` in `coturn` to mint temporary credentials.
- `TURN_CREDENTIAL_TTL_SEC` — Lifetime of minted TURN credentials (default `3600`).
- `TURN_USERNAME` / `TURN_CREDENTIAL` — Optional static TURN credentials if not using HMAC REST auth.
- `ROOM_TTL_MS` — Room expiration lifetime in milliseconds (default `900000`).
- `ALLOWED_ORIGINS` — Optional comma-separated WebSocket `Origin` allowlist for production deployments.

## Large-File Cross-Device Testing Plan

| File Size | Verification Focus | Status Notes |
| --- | --- | --- |
| 10 MB | Pairing, direct route, SHA-256 digest match, history entry | Testable across two tabs or devices |
| 500 MB | Sustained throughput, backpressure drain, memory stability | Verify via DevTools Memory & Diagnostics |
| 1 GB | Streaming disk write (`fs-access` / `opfs`), pause/resume | Requires desktop Chrome/Edge or OPFS |
| 5 GB | Long-running DTLS stability, thermal throttling on mobile | Must run on real hardware devices |
| 10 GB+ | End-to-end disk streaming & SHA-256 integrity across Wi-Fi | Must run on real target devices before production claims |

> **Honest capability note:** Browser-to-browser transfers larger than ~512 MB require File System Access API (Chromium desktop) or OPFS with sufficient free storage. Mobile Safari and restricted WebViews may hit memory limits on multi-gigabyte files. ULTRASEND detects these capabilities upfront and displays a warning before accepting.
