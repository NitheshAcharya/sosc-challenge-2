"use strict";

/*
  OpenSource Buddy - optional local AI Repository Assistant server
  ----------------------------------------------------------------
  Small zero-dependency Node.js server for local development that:
    * serves the static OpenSource Buddy site, and
    * delegates /api/assistant and /api/assistant/status to the shared
      handler module in api/_lib/assistant.js (also used by Vercel).

  The Groq API key stays in the backend environment (.env / process.env) and is
  never sent to the browser, included in responses, or written to logs.
  No repository code is executed or modified by this server.
*/

const http = require("node:http");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");

const assistant = require("../api/_lib/assistant");

const PROJECT_ROOT = path.resolve(__dirname, "..");

/* --------------------------------------------------------------------------
   Local .env loading
   -------------------------------------------------------------------------- */

function loadDotEnv(options) {
  const opts = options || {};
  const targetEnv = opts.env || process.env;
  const envFile = path.resolve(
    opts.envFile || targetEnv.ENV_FILE || path.join(PROJECT_ROOT, ".env")
  );

  let text;

  try {
    text = fs.readFileSync(envFile, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return { loaded: false, path: envFile, applied: 0 };
    }

    throw error;
  }

  const parsed = assistant.parseEnvFile(text);
  let applied = 0;

  Object.keys(parsed).forEach((key) => {
    if (targetEnv[key] === undefined || targetEnv[key] === "") {
      targetEnv[key] = parsed[key];
      applied += 1;
    }
  });

  return { loaded: true, path: envFile, applied };
}

/* --------------------------------------------------------------------------
   Static file server
   -------------------------------------------------------------------------- */

function contentTypeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const types = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".map": "application/json; charset=utf-8",
    ".md": "text/markdown; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".wasm": "application/wasm",
  };
  return types[ext] || "application/octet-stream";
}

async function serveStatic(req, res, pathname, root) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, {
      "Content-Type": "text/plain; charset=utf-8",
      Allow: "GET, HEAD",
      "X-Content-Type-Options": "nosniff",
    });
    res.end("Method Not Allowed");
    return;
  }

  let decoded;

  try {
    decoded = decodeURIComponent(pathname);
  } catch (error) {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad Request");
    return;
  }

  if (decoded === "/") {
    decoded = "/index.html";
  }

  if (decoded.includes("\u0000") || decoded.includes("\\") || decoded.includes(":")) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  const segments = decoded.split("/").filter(Boolean);

  // Never serve dotfiles (.env, .git, .gitignore), backend source, or API helpers.
  if (
    segments.some((segment) => {
      const lower = segment.toLowerCase();
      return (
        segment.startsWith(".") ||
        lower === "server" ||
        lower === "api" ||
        lower === "node_modules"
      );
    })
  ) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  let filePath = path.resolve(root, ...segments);
  const relative = path.relative(root, filePath);

  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  let stat;

  try {
    stat = await fsp.stat(filePath);
    if (!stat.isFile() && !path.extname(filePath)) {
      const htmlPath = `${filePath}.html`;
      stat = await fsp.stat(htmlPath);
      filePath = htmlPath;
    }
  } catch (error) {
    // Support clean URLs (e.g. /git-visualizer -> /git-visualizer.html) locally.
    if (!path.extname(filePath)) {
      const htmlPath = `${filePath}.html`;
      try {
        stat = await fsp.stat(htmlPath);
        filePath = htmlPath;
      } catch (innerError) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }
    } else {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }
  }

  if (!stat.isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
    return;
  }

  const headers = {
    "Content-Type": contentTypeFor(filePath),
    "Content-Length": stat.size,
    "Cache-Control": "no-cache",
    "X-Content-Type-Options": "nosniff",
  };

  if (req.method === "HEAD") {
    res.writeHead(200, headers);
    res.end();
    return;
  }

  res.writeHead(200, headers);
  const stream = fs.createReadStream(filePath);
  stream.on("error", () => {
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    }
    res.end();
  });
  stream.pipe(res);
}

/* --------------------------------------------------------------------------
   Server factory
   -------------------------------------------------------------------------- */

function createAppServer(options) {
  const opts = options || {};
  const root = path.resolve(opts.root || PROJECT_ROOT);
  const config = Object.assign(
    {
      host: assistant.DEFAULT_HOST,
      port: assistant.DEFAULT_PORT,
      token: "",
      model: assistant.DEFAULT_MODEL,
      groqApiUrl: assistant.DEFAULT_GROQ_API_URL,
      timeoutMs: assistant.DEFAULT_TIMEOUT_MS,
      maxTokens: assistant.DEFAULT_MAX_TOKENS,
    },
    opts.config || {}
  );
  const fetchImpl = opts.fetchImpl || globalThis.fetch;

  const server = http.createServer(async (req, res) => {
    let pathname = "/";

    try {
      const parsed = new URL(req.url || "/", "http://localhost");
      pathname = parsed.pathname;
    } catch (error) {
      assistant.sendError(res, 400, "invalid_url", "The request URL is not valid.");
      return;
    }

    try {
      if (pathname === "/api/assistant/status") {
        await assistant.handleStatusRequest(req, res, config);
        return;
      }

      if (pathname === "/api/assistant") {
        await assistant.handleAssistantRequest(req, res, config, { fetchImpl });
        return;
      }

      if (pathname.startsWith("/api/")) {
        assistant.sendError(res, 404, "not_found", "Unknown API endpoint.");
        return;
      }

      await serveStatic(req, res, pathname, root);
    } catch (error) {
      if (res.headersSent) {
        if (!res.writableEnded) {
          res.end();
        }
        return;
      }

      if (error && error.isAssistantError) {
        assistant.sendError(res, error.status, error.code, error.message);
        return;
      }

      console.error(
        `[repo-analyzer] Internal error while handling ${req.method || "request"} ${pathname}.`
      );
      assistant.sendError(
        res,
        500,
        "internal_error",
        "The backend hit an unexpected error. Please try again."
      );
    }
  });

  return server;
}

/* --------------------------------------------------------------------------
   CLI entry point
   -------------------------------------------------------------------------- */

function main() {
  let envInfo;

  try {
    envInfo = loadDotEnv();
  } catch (error) {
    console.error(
      `[repo-analyzer] Could not read .env: ${error && error.code ? error.code : "unknown error"}.`
    );
    process.exitCode = 1;
    return;
  }

  let config;

  try {
    config = assistant.configFromEnv(process.env);
  } catch (error) {
    console.error(`[repo-analyzer] Configuration error: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  const server = createAppServer({ config });

  server.on("error", (error) => {
    if (error && error.code === "EADDRINUSE") {
      console.error(
        `[repo-analyzer] Port ${config.port} is already in use. Stop the other process or set PORT in .env.`
      );
    } else {
      console.error(`[repo-analyzer] Server error: ${error && error.code ? error.code : "unknown"}.`);
    }
    process.exitCode = 1;
  });

  server.listen(config.port, config.host, () => {
    const address = server.address();
    const port = address && typeof address === "object" ? address.port : config.port;
    const displayHost = config.host === "0.0.0.0" || config.host === "::" ? "127.0.0.1" : config.host;
    console.log(`[repo-analyzer] OpenSource Buddy server running at http://${displayHost}:${port}/`);
    console.log(`[repo-analyzer] Repository Analyzer: http://${displayHost}:${port}/repository-analyzer.html`);

    if (config.token) {
      console.log(
        `[repo-analyzer] AI Assistant configured with Groq Cloud model: ${config.model} (API key loaded, not displayed).`
      );
    } else {
      console.warn(
        `[repo-analyzer] AI Assistant is unavailable: GROQ_API_KEY is not set. Copy .env.example to .env (${envInfo.loaded ? envInfo.path : path.join(PROJECT_ROOT, ".env")}), add your Groq API key, and restart. The Repository Analyzer still works without AI.`
      );
    }
  });

  function shutdown() {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 3000).unref();
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

if (require.main === module) {
  main();
}

module.exports = {
  PROJECT_ROOT,
  DEFAULT_HOST: assistant.DEFAULT_HOST,
  DEFAULT_PORT: assistant.DEFAULT_PORT,
  DEFAULT_MODEL: assistant.DEFAULT_MODEL,
  DEFAULT_GROQ_API_URL: assistant.DEFAULT_GROQ_API_URL,
  DEFAULT_TIMEOUT_MS: assistant.DEFAULT_TIMEOUT_MS,
  DEFAULT_MAX_TOKENS: assistant.DEFAULT_MAX_TOKENS,
  MAX_BODY_BYTES: assistant.MAX_BODY_BYTES,
  MAX_QUESTION_CHARS: assistant.MAX_QUESTION_CHARS,
  MAX_CONTEXT_FINDINGS: assistant.MAX_CONTEXT_FINDINGS,
  SYSTEM_PROMPT: assistant.SYSTEM_PROMPT,
  TASK_INSTRUCTIONS: assistant.TASK_INSTRUCTIONS,
  parseEnvFile: assistant.parseEnvFile,
  loadDotEnv,
  configFromEnv: assistant.configFromEnv,
  sanitizeContext: assistant.sanitizeContext,
  sanitizeHistory: assistant.sanitizeHistory,
  validateAssistantRequest: assistant.validateAssistantRequest,
  buildMessages: assistant.buildMessages,
  extractAnswerContent: assistant.extractAnswerContent,
  callGroq: assistant.callGroq,
  mapProviderError: assistant.mapProviderError,
  createAppServer,
  serveStatic,
};
