// Vercel's build command. On a production build it migrates the production database first, then builds,
// so new code never goes live ahead of its tables, and a failed migration fails the deploy (the previous
// version stays live). Preview builds share the database settings but never migrate: unreleased migrations
// must not reach production data. See ADR 0010.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

// Local runs read .env like drizzle.config.ts does; on Vercel there is no .env and the variables are set.
if (existsSync(".env")) process.loadEnvFile(".env");

const run = (command, args) => {
  const result = spawnSync(command, args, { stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

if (process.env.VERCEL_ENV === "production") {
  if (!process.env.DATABASE_URL_UNPOOLED) {
    console.error("DATABASE_URL_UNPOOLED is not set for production; refusing to build without migrating.");
    process.exit(1);
  }
  console.log("Production build: applying database migrations before building.");
  run("pnpm", ["exec", "drizzle-kit", "migrate"]);
} else {
  console.log(`Skipping migrations (VERCEL_ENV=${process.env.VERCEL_ENV ?? "unset"}): only production builds migrate.`);
}
run("pnpm", ["exec", "next", "build"]);
