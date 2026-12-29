"use strict";

/*
  Vercel Serverless Function: GET /api/assistant/status
  Reports whether GROQ_API_KEY is configured in the deployment environment
  without ever returning the key value.
*/

const {
  configFromEnv,
  sendError,
  handleStatusRequest,
} = require("../_lib/assistant");

module.exports = async function handler(req, res) {
  let config;

  try {
    config = configFromEnv(process.env);
  } catch (error) {
    sendError(res, 500, "invalid_config", "Server configuration error. Check your environment variables.");
    return;
  }

  try {
    await handleStatusRequest(req, res, config);
  } catch (error) {
    if (res.headersSent) {
      if (!res.writableEnded) {
        res.end();
      }
      return;
    }

    console.error("[repo-analyzer] Internal error in /api/assistant/status.");
    sendError(res, 500, "internal_error", "The backend hit an unexpected error. Please try again.");
  }
};
