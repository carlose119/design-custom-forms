import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { buildAppDeps } from "./lib/deps.js";

const app = createApp(buildAppDeps());
const port = Number(process.env["PORT"] ?? 3001);

serve({ fetch: app.fetch, port }, () => {
  console.log(`API server running on http://localhost:${port}`);
});
