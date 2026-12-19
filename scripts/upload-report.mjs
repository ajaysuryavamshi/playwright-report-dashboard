#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const reportPathArg = process.argv[2] || "test-results/results.json";
const reportPath = resolve(process.cwd(), reportPathArg);

const dashboardUrl = (process.env.DASHBOARD_URL || "http://localhost:3000").replace(
  /\/+$/,
  ""
);
const apiKey = process.env.INGEST_API_KEY;
const projectSlug = process.env.PROJECT_SLUG || "web-app";
const projectName = process.env.PROJECT_NAME || projectSlug;
const env = process.env.TEST_ENV || process.env.ENV || "ci";
const branch = process.env.BRANCH || process.env.GITHUB_REF_NAME || "main";

if (!apiKey) {
  console.error("Error: INGEST_API_KEY environment variable is required.");
  process.exit(1);
}

let report;
try {
  const raw = await readFile(reportPath, "utf8");
  report = JSON.parse(raw);
} catch (error) {
  console.error(`Error: Failed to read Playwright report at ${reportPath}`);
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const endpoint = `${dashboardUrl}/api/runs/ingest`;
console.log(`Uploading ${reportPathArg} to ${endpoint} for project "${projectSlug}"...`);

const response = await fetch(endpoint, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "x-api-key": apiKey,
  },
  body: JSON.stringify({
    projectSlug,
    projectName,
    env,
    branch,
    report,
  }),
});

const text = await response.text();
let payload;
try {
  payload = JSON.parse(text);
} catch {
  payload = { raw: text };
}

if (!response.ok) {
  console.error(`Upload failed (${response.status}):`, payload);
  process.exit(1);
}

console.log("Upload succeeded:", payload);
if (payload?.runId) {
  console.log(`View run: ${dashboardUrl}/runs/${payload.runId}`);
}
