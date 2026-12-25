import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createApiApp } from "./server/app.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = createApiApp();

  // Avoid noisy /favicon.ico 404s in dev and prod
  app.get("/favicon.ico", (_req, res) => {
    const svgPath = path.resolve(__dirname, "public", "favicon.svg");
    if (fs.existsSync(svgPath)) {
      res.type("image/svg+xml").sendFile(svgPath);
      return;
    }
    res.status(204).end();
  });

  // Dev vs Production static/Vite serving
  const distDir = path.resolve(__dirname, "dist");
  const isTsx = process.execArgv.some((arg) => arg.includes("tsx"));
  const isProd =
    process.env.NODE_ENV === "production" ||
    (!isTsx &&
      process.env.NODE_ENV !== "development" &&
      fs.existsSync(path.join(distDir, "index.html")));

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(
      `Boletim TempoRN server (${isProd ? "production" : "development"}) listening on http://0.0.0.0:${port}`
    );
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
