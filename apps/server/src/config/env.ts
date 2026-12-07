import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? "development",
  WEB_ORIGIN: process.env.WEB_ORIGIN ?? "http://localhost:5173",
  API_HOST: process.env.API_HOST ?? "0.0.0.0",
  API_PORT: Number(process.env.API_PORT ?? 4000),
  API_BASE_URL: process.env.API_BASE_URL ?? "http://localhost:4000",
  SESSION_SECRET: process.env.SESSION_SECRET ?? "dev-only-session-secret-change-me",
  ROOM_CODE_SECRET: process.env.ROOM_CODE_SECRET ?? "dev-only-room-secret-change-me",
  LOG_LEVEL: process.env.LOG_LEVEL ?? "info",
} as const;
