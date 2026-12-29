import { getConfig } from '../env.js';
import { isSafeHttpUrl } from '../security.js';

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmResult {
  text: string;
  model: string;
  finishReason?: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  durationMs: number;
}

export class AiNotConfiguredError extends Error {
  status = 503;
  code = 'AI_NOT_CONFIGURED';
  constructor() {
    super('AI_API_KEY belum diisi di .env. Isi AI_BASE_URL, AI_API_KEY, dan AI_MODEL untuk memakai DesainView.');
  }
}

export function requireAiConfig() {
  const cfg = getConfig();
  if (!cfg.aiApiKey) {
    throw new AiNotConfiguredError();
  }
  return cfg;
}

/**
 * Strict live OpenAI-compatible /chat/completions call (mock mode removed).
 */
export async function callOpenAiCompatible(
  messages: LlmMessage[],
  opts?: { model?: string; temperature?: number; jsonMode?: boolean; maxTokens?: number }
): Promise<LlmResult> {
  const cfg = requireAiConfig();
  const started = Date.now();
  const model = !opts?.model || opts.model === 'auto' ? cfg.aiModel : opts.model;
  const body: Record<string, unknown> = {
    model,
    messages,
    temperature: opts?.temperature ?? 0.35,
    max_tokens: opts?.maxTokens ?? 4096,
  };
  if (opts?.jsonMode) {
    body.response_format = { type: 'json_object' };
  }

  if (!isSafeHttpUrl(cfg.aiBaseUrl)) {
    throw new Error('AI_BASE_URL harus menggunakan protokol http:// atau https://.');
  }

  const res = await fetch(`${cfg.aiBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.aiApiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`Provider AI mengembalikan HTTP ${res.status}. Periksa AI_BASE_URL, AI_API_KEY, dan AI_MODEL di .env.`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
    model?: string;
  };
  const text = data.choices?.[0]?.message?.content ?? '';
  const finishReason = data.choices?.[0]?.finish_reason;
  const inputTokens = data.usage?.prompt_tokens ?? Math.ceil(JSON.stringify(messages).length / 4);
  const outputTokens = data.usage?.completion_tokens ?? Math.ceil(text.length / 4);
  return {
    text,
    model: data.model ?? model,
    finishReason,
    inputTokens,
    outputTokens,
    costUsd: Number(((inputTokens * 0.14 + outputTokens * 0.28) / 1_000_000).toFixed(6)),
    durationMs: Date.now() - started,
  };
}

/**
 * Streams real tokens from an OpenAI-compatible SSE endpoint (`stream: true`).
 */
export async function streamOpenAiCompatible(
  messages: LlmMessage[],
  opts: { model?: string; temperature?: number; maxTokens?: number },
  onDelta: (delta: { text?: string; reasoning?: string }) => void
): Promise<LlmResult> {
  const cfg = requireAiConfig();
  const started = Date.now();
  const model = !opts.model || opts.model === 'auto' ? cfg.aiModel : opts.model;

  const res = await fetch(`${cfg.aiBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.aiApiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      temperature: opts.temperature ?? 0.5,
      max_tokens: opts.maxTokens ?? 4096,
    }),
  });

  if (!res.ok || !res.body) {
    throw new Error(`Stream provider AI gagal (HTTP ${res.status}). Periksa AI_BASE_URL, AI_API_KEY, dan AI_MODEL.`);
  }

  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith('data:')) continue;
      const dataStr = line.slice(5).trim();
      if (dataStr === '[DONE]') continue;
      try {
        const chunk = JSON.parse(dataStr) as {
          choices?: Array<{ delta?: { content?: string; reasoning_content?: string } }>;
        };
        const delta = chunk.choices?.[0]?.delta;
        if (delta?.reasoning_content) onDelta({ reasoning: delta.reasoning_content });
        if (delta?.content) {
          fullText += delta.content;
          onDelta({ text: delta.content });
        }
      } catch {
        // skip partial SSE line
      }
    }
  }

  const inputTokens = Math.ceil(JSON.stringify(messages).length / 4);
  const outputTokens = Math.ceil(fullText.length / 4);
  return {
    text: fullText,
    model,
    inputTokens,
    outputTokens,
    costUsd: Number(((inputTokens * 0.14 + outputTokens * 0.28) / 1_000_000).toFixed(6)),
    durationMs: Date.now() - started,
  };
}

export function extractJsonBlock<T>(raw: string): T | null {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : raw).trim();
  try {
    return JSON.parse(candidate) as T;
  } catch {
    return null;
  }
}

export async function callOpenAiCompatibleJson<T>(
  messages: LlmMessage[],
  opts?: { model?: string; maxTokens?: number }
): Promise<{ data: T; result: LlmResult }> {
  const first = await callOpenAiCompatible(messages, { ...opts, jsonMode: true });
  const parsed = extractJsonBlock<T>(first.text);
  if (parsed !== null) return { data: parsed, result: first };

  const retry = await callOpenAiCompatible(
    [
      ...messages,
      { role: 'assistant', content: first.text },
      { role: 'user', content: 'Output sebelumnya bukan JSON valid. Balas HANYA JSON valid tanpa teks tambahan.' },
    ],
    { ...opts, jsonMode: true, temperature: 0.1 }
  );
  const parsedRetry = extractJsonBlock<T>(retry.text);
  if (parsedRetry === null) {
    throw new Error('Model AI tidak mengembalikan JSON valid setelah 2 percobaan.');
  }
  return { data: parsedRetry, result: retry };
}
