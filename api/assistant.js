"use strict";

/*
  Vercel Serverless Function: POST /api/assistant
  Proxies bounded Repository Analyzer context to Groq Cloud using the
  server-side GROQ_API_KEY environment variable.
*/

const {
  configFromEnv,
  sendError,
  handleAssistantRequest,
} = require("./_lib/assistant");

async function handler(req, res) {
  let config;

  try {
    config = configFromEnv(process.env);
  } catch (error) {
    sendError(res, 500, "invalid_config", "Server configuration error. Check your environment variables.");
    return;
  }

  try {
    await handleAssistantRequest(req, res, config, { fetchImpl: globalThis.fetch });
  } catch (error) {
    if (res.headersSent) {
      if (!res.writableEnded) {
        res.end();
      }
      return;
    }

    console.error("[repo-analyzer] Internal error in /api/assistant.");
    sendError(res, 500, "internal_error", "The backend hit an unexpected error. Please try again.");
  }
}

handler.config = {
  api: {
    bodyParser: false,
  },
};

module.exports = handler;
