import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { env } from "@/env";

/** Minimal surface we use from the SDK; tests pass a fake that satisfies it. */
export type ClaudeLike = {
  messages: { create: (params: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message> };
};

export type StructuredFailure =
  | "no_api_key"
  | "timeout"
  | "rate_limited"
  | "refused"
  | "truncated"
  | "invalid_output"
  | "api_error";

export type StructuredResult<T> = { ok: true; data: T; model: string } | { ok: false; reason: StructuredFailure };

let cachedClient: Anthropic | undefined;

/** Returns null when ANTHROPIC_API_KEY is missing (callers degrade to manual entry). */
export function getClaude(): ClaudeLike | null {
  const apiKey = env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  // 60s per attempt, SDK retries 408/409/429/5xx and connection errors twice with backoff.
  cachedClient ??= new Anthropic({ apiKey, timeout: 60_000, maxRetries: 2 });
  return cachedClient;
}

export function isClaudeAvailable(): boolean {
  return Boolean(env.ANTHROPIC_API_KEY);
}

/** `effort` is accepted only by the 5.x generation; older ids (e.g. haiku-4-5) 400 on it. */
function supportsEffort(model: string): boolean {
  return /^claude-(haiku|sonnet|opus|fable|mythos)-5/.test(model);
}

/** JSON Schema for structured outputs: draft keywords the API does not accept are removed. */
export function toOutputJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { io: "output" }) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

/**
 * One non-streaming Messages call constrained to `schema` via output_config.format (structured outputs).
 * Deliberately avoids forced tool_choice (rejected by several 5.x models) and sampling params
 * (rejected on the 5.x generation). Never logs prompts, files or model output.
 */
export async function callStructured<T>(opts: {
  client?: ClaudeLike | null;
  system: string;
  content: Anthropic.ContentBlockParam[];
  schema: z.ZodType<T>;
  maxTokens?: number;
  model?: string;
}): Promise<StructuredResult<T>> {
  const client = opts.client === undefined ? getClaude() : opts.client;
  if (!client) return { ok: false, reason: "no_api_key" };
  const model = opts.model ?? env.ANTHROPIC_MODEL;

  let msg: Anthropic.Message;
  try {
    msg = await client.messages.create({
      model,
      max_tokens: opts.maxTokens ?? 4096,
      system: opts.system,
      messages: [{ role: "user", content: opts.content }],
      output_config: {
        ...(supportsEffort(model) ? { effort: "low" as const } : {}),
        format: { type: "json_schema", schema: toOutputJsonSchema(opts.schema) },
      },
    });
  } catch (e) {
    if (e instanceof Anthropic.APIConnectionTimeoutError) return { ok: false, reason: "timeout" };
    if (e instanceof Anthropic.RateLimitError) return { ok: false, reason: "rate_limited" };
    // Only the class/status is logged: error bodies can echo request content.
    console.error("[claude] request failed", e instanceof Anthropic.APIError ? `status ${e.status}` : "network");
    return { ok: false, reason: "api_error" };
  }

  if (msg.stop_reason === "refusal") return { ok: false, reason: "refused" };
  if (msg.stop_reason === "max_tokens") return { ok: false, reason: "truncated" };
  const text = msg.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text;
  if (!text) return { ok: false, reason: "invalid_output" };
  try {
    const parsed = opts.schema.safeParse(JSON.parse(text));
    if (!parsed.success) return { ok: false, reason: "invalid_output" };
    return { ok: true, data: parsed.data, model: msg.model };
  } catch {
    return { ok: false, reason: "invalid_output" };
  }
}

/** Build the image/document block for a stored upload. */
export function fileBlock(bytes: Uint8Array, mime: string): Anthropic.ContentBlockParam | null {
  const data = Buffer.from(bytes).toString("base64");
  if (mime === "application/pdf") {
    return { type: "document", source: { type: "base64", media_type: "application/pdf", data } };
  }
  if (mime === "image/jpeg" || mime === "image/png" || mime === "image/webp") {
    return { type: "image", source: { type: "base64", media_type: mime, data } };
  }
  return null; // e.g. image/heic: not accepted by the vision API
}

/** Anthropic rejects base64 images above 5 MB. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
