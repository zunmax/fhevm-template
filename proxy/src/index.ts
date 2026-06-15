/**
 * @file proxy/src/index.ts
 * @description Backend proxy for the Zama mainnet relayer. Holds `x-api-key`
 *   server-side so it never reaches the browser bundle.
 *
 * Hardening: helmet (HSTS, X-CTO, etc.), CORS allowlist with cached preflight,
 * method allowlist, 2048-char URL cap, locked upstream origin, header allowlist
 * in/out, configurable `trust proxy`, 10 MB body cap, 60 req/min rate limit.
 */

import { config as loadEnv } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import express, { type Request, type Response, type NextFunction } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";

const __dirname = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(__dirname, "../../.env") });

/* ---------- env validation ---------- */

const PORT = Number(process.env.PROXY_PORT ?? 8787);
const UPSTREAM_RAW = process.env.RELAYER_UPSTREAM_URL ?? "https://relayer.mainnet.zama.org";
const API_KEY = process.env.ZAMA_FHEVM_API_KEY?.trim();
const ALLOWED_ORIGINS_RAW = process.env.ALLOWED_ORIGIN?.trim();
const TRUST_PROXY = process.env.TRUST_PROXY?.trim() ?? "0";
const RATE_LIMIT_MAX = Number(process.env.RATE_LIMIT_MAX ?? 60);
const RATE_LIMIT_WINDOW_MS = Number(process.env.RATE_LIMIT_WINDOW_MS ?? 60_000);
const PREFLIGHT_MAX_AGE = Number(process.env.PREFLIGHT_MAX_AGE ?? 600);

if (!API_KEY || API_KEY === "your_zama_relayer_api_key") {
    throw new Error(
        "Missing ZAMA_FHEVM_API_KEY. Apply at https://forms.gle/jq84zEek1oiv3kBz9 and set it in .env.",
    );
}
/* `trim()` only strips outer whitespace; an internal space (paste artifact) ships as a malformed key → 401. */
if (/\s/.test(API_KEY)) {
    throw new Error("ZAMA_FHEVM_API_KEY contains whitespace - paste artifact?");
}
if (!ALLOWED_ORIGINS_RAW) {
    throw new Error(
        "Missing ALLOWED_ORIGIN. Set the dApp origin(s) in .env, comma-separated for multiple " +
        "(e.g. http://localhost:5173,https://app.example.com).",
    );
}

/* Upstream URL must be https in non-localhost configs. We extract its origin
 * once and re-validate per request that the resolved fetch URL stays on it. */
let UPSTREAM_ORIGIN: string;
try {
    const u = new URL(UPSTREAM_RAW);
    if (u.protocol !== "https:" && u.hostname !== "127.0.0.1" && u.hostname !== "localhost") {
        throw new Error(`Upstream must be https (got ${u.protocol})`);
    }
    UPSTREAM_ORIGIN = u.origin;
} catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid RELAYER_UPSTREAM_URL: ${msg}`);
}

const ALLOWED_ORIGINS = new Set(
    ALLOWED_ORIGINS_RAW.split(",").map((s) => s.trim()).filter(Boolean),
);

/* ---------- constants ---------- */

const ALLOWED_METHODS = new Set(["GET", "POST", "OPTIONS"]);
const MAX_URL_LENGTH = 2048;

/* RFC 7230 hop-by-hop headers + content-encoding/length: Node's `fetch()` decodes gzip/br
 * before `.arrayBuffer()`, so forwarding the encoding header would mislabel the body. */
const RESPONSE_HEADER_DENYLIST = new Set([
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
    "set-cookie",
    "x-powered-by",
    "content-encoding",
    "content-length",
]);

/* Tight allowlist - only headers the relayer SDK relies on get forwarded.
 * `zama-sdk-*` are sent by the SDK; preflight rejects without them. */
const REQUEST_HEADER_ALLOWLIST = new Set([
    "content-type",
    "accept",
    "zama-sdk-version",
    "zama-sdk-name",
]);

/* ---------- app ---------- */

const app = express();
app.disable("x-powered-by");
app.disable("etag");

/* `trust proxy`: only set when behind a trusted reverse proxy. Never `true` on
 * a public server: attackers spoof X-Forwarded-For and bypass the rate limiter.
 * Accepts "0" (default), a hop count, "loopback", or a CIDR list. */
if (TRUST_PROXY !== "0") {
    const numeric = Number(TRUST_PROXY);
    app.set("trust proxy", Number.isInteger(numeric) && numeric > 0 ? numeric : TRUST_PROXY);
}

/* CORP disabled: this proxy intentionally serves cross-origin to the dApp. */
app.use(
    helmet({
        crossOriginResourcePolicy: false,
        contentSecurityPolicy: false,  /* this is an API, not HTML */
    }),
);

/* Echo only allowlisted origins; cache preflight to avoid OPTIONS per call. */
app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin && ALLOWED_ORIGINS.has(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        res.setHeader(
            "Access-Control-Allow-Headers",
            "content-type, zama-sdk-version, zama-sdk-name",
        );
        res.setHeader("Access-Control-Max-Age", String(PREFLIGHT_MAX_AGE));
    }
    if (req.method === "OPTIONS") {
        res.status(204).end();
        return;
    }
    next();
});

app.use(express.raw({ type: "*/*", limit: "10mb" }));

app.use(
    "/relayer",
    rateLimit({
        windowMs: RATE_LIMIT_WINDOW_MS,
        max: RATE_LIMIT_MAX,
        standardHeaders: true,
        legacyHeaders: false,
    }),
);

app.use("/relayer", async (req: Request, res: Response) => {
    /* Origin gate: a public proxy lets anyone drain the API key budget. */
    const origin = req.headers.origin;
    if (!origin || !ALLOWED_ORIGINS.has(origin)) {
        res.status(403).json({ error: "forbidden_origin" });
        return;
    }

    /* Method allowlist. */
    if (!ALLOWED_METHODS.has(req.method)) {
        res.setHeader("Allow", "GET, POST, OPTIONS");
        res.status(405).json({ error: "method_not_allowed" });
        return;
    }

    /* URL length sanity. */
    if (req.url.length > MAX_URL_LENGTH) {
        res.status(414).json({ error: "uri_too_long" });
        return;
    }

    /* WHATWG URL parser normalizes `..` and locks resolution to the upstream origin. */
    let target: URL;
    try {
        target = new URL(req.url, UPSTREAM_ORIGIN);
    } catch {
        res.status(400).json({ error: "bad_request_url" });
        return;
    }
    if (target.origin !== UPSTREAM_ORIGIN) {
        /* Defense in depth against malformed URLs or future Express changes. */
        res.status(400).json({ error: "upstream_origin_mismatch" });
        return;
    }

    /* Build an outbound header set: tight allowlist + injected key. */
    const outHeaders: Record<string, string> = { "x-api-key": API_KEY as string };
    for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === "string" && REQUEST_HEADER_ALLOWLIST.has(k.toLowerCase())) {
            outHeaders[k] = v;
        }
    }
    if (!outHeaders["content-type"] && (req.method === "POST" || req.method === "PUT")) {
        outHeaders["content-type"] = "application/json";
    }

    try {
        const upstream = await fetch(target, {
            method: req.method,
            headers: outHeaders,
            body: ["GET", "HEAD"].includes(req.method)
                ? undefined
                : new Uint8Array(req.body as Buffer),
        });

        res.status(upstream.status);
        upstream.headers.forEach((value, key) => {
            if (!RESPONSE_HEADER_DENYLIST.has(key.toLowerCase())) {
                res.setHeader(key, value);
            }
        });
        res.send(Buffer.from(await upstream.arrayBuffer()));
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[proxy] upstream error: ${msg}`);
        res.status(502).json({ error: "upstream_unreachable" });
    }
});

app.get("/health", (_req: Request, res: Response) => {
    res.json({
        ok: true,
        upstream: UPSTREAM_ORIGIN,
        allowedOrigins: [...ALLOWED_ORIGINS],
        trustProxy: TRUST_PROXY,
        rateLimit: { max: RATE_LIMIT_MAX, windowMs: RATE_LIMIT_WINDOW_MS },
    });
});

app.listen(PORT, () => {
    console.log(`[proxy] listening on http://localhost:${PORT}`);
    console.log(`[proxy] forwarding /relayer/* -> ${UPSTREAM_ORIGIN}`);
    console.log(`[proxy] CORS allowed origins: ${[...ALLOWED_ORIGINS].join(", ")}`);
    console.log(`[proxy] rate limit: ${RATE_LIMIT_MAX} req / ${RATE_LIMIT_WINDOW_MS}ms / IP`);
    console.log(`[proxy] trust proxy: ${TRUST_PROXY}`);
    console.log(`[proxy] in your frontend .env, set:`);
    console.log(`[proxy]   VITE_RELAYER_PROXY_URL=http://localhost:${PORT}/relayer/v1`);
});
