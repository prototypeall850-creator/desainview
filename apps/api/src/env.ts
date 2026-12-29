import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootEnvPath = resolve(__dirname, '../../../.env');
const apiEnvPath = resolve(__dirname, '../.env');

function loadEnvFile(filePath: string) {
  if (!existsSync(filePath)) return;
  const content = readFileSync(filePath, 'utf-8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(rootEnvPath);
loadEnvFile(apiEnvPath);

export interface AppConfig {
  port: number;
  databaseUrl: string;
  aiBaseUrl: string;
  aiApiKey: string;
  aiModel: string;
  aiDesignModel: string;
  appAccessKey: string;
  publicBaseUrl: string;
  allowedOrigins: string[];
  webDistDir: string;
}

export function getConfig(): AppConfig {
  const aiApiKey = process.env.AI_API_KEY || process.env.OPENAI_API_KEY || '';
  const aiModel = process.env.AI_MODEL || process.env.OPENAI_MODEL || 'deepseek/deepseek-chat';
  const rawOrigins =
    process.env.ALLOWED_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:3001';
  return {
    port: Number(process.env.PORT || 3001),
    databaseUrl: process.env.DATABASE_URL || '',
    aiBaseUrl: (process.env.AI_BASE_URL || process.env.OPENAI_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/+$/, ''),
    aiApiKey,
    aiModel,
    aiDesignModel: process.env.AI_DESIGN_MODEL || aiModel,
    appAccessKey: process.env.APP_ACCESS_KEY || '',
    publicBaseUrl: (process.env.PUBLIC_BASE_URL || 'http://localhost:3001').replace(/\/+$/, ''),
    allowedOrigins: rawOrigins.split(',').map((s) => s.trim()).filter(Boolean),
    webDistDir: process.env.WEB_DIST_DIR || resolve(__dirname, '../../web/dist'),
  };
}
