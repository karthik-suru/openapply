// Pluggable AI layer. Bring your own free key (OpenRouter, Gemini, Groq),
// run a local model with Ollama, or point at any OpenAI-compatible endpoint.
// With no provider configured, callers fall back to deterministic local logic.

const PROVIDERS = {
  openrouter: {
    id: "openrouter",
    label: "OpenRouter (free models)",
    keyRequired: true,
    defaultBase: "https://openrouter.ai/api/v1",
    defaultModel: "z-ai/glm-5.3:free",
    signupUrl: "https://openrouter.ai/keys",
    notes: "Models ending in :free are free but limited (about 50 requests/day, 1,000/day after a one-time $10 credit purchase).",
    envKeys: ["OPENROUTER_API_KEY"],
  },
  gemini: {
    id: "gemini",
    label: "Google Gemini API (free tier)",
    keyRequired: true,
    defaultBase: "https://generativelanguage.googleapis.com/v1beta",
    defaultModel: "gemini-flash-lite-latest",
    signupUrl: "https://aistudio.google.com/apikey",
    notes: "Google AI Studio keys have a free tier with daily limits; Flash-Lite models are the most generous.",
    envKeys: ["GEMINI_API_KEY", "GOOGLE_API_KEY"],
  },
  groq: {
    id: "groq",
    label: "Groq (free tier)",
    keyRequired: true,
    defaultBase: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    signupUrl: "https://console.groq.com/keys",
    notes: "Fast OpenAI-compatible inference with a free developer tier and rate limits.",
    envKeys: ["GROQ_API_KEY"],
  },
  ollama: {
    id: "ollama",
    label: "Ollama (local, unlimited)",
    keyRequired: false,
    defaultBase: "http://localhost:11434/v1",
    defaultModel: "llama3.2",
    signupUrl: "https://ollama.com/download",
    notes: "Runs entirely on your machine. Install Ollama and `ollama pull llama3.2` (or any model you like).",
    envKeys: [],
  },
  custom: {
    id: "custom",
    label: "Custom OpenAI-compatible endpoint",
    keyRequired: false,
    defaultBase: "",
    defaultModel: "",
    signupUrl: "",
    notes: "LM Studio, vLLM, llama.cpp server, Together, or any OpenAI-compatible /chat/completions endpoint.",
    envKeys: ["AI_API_KEY"],
  },
  local: {
    id: "local",
    label: "No AI provider (built-in templates)",
    keyRequired: false,
    defaultBase: "",
    defaultModel: "",
    signupUrl: "",
    notes: "OpenApply's deterministic writers and ATS engine. Works offline with no keys.",
    envKeys: [],
  },
};

export function providerCatalog() {
  return Object.values(PROVIDERS).map((p) => ({
    id: p.id,
    label: p.label,
    keyRequired: p.keyRequired,
    defaultBase: p.defaultBase,
    defaultModel: p.defaultModel,
    signupUrl: p.signupUrl,
    notes: p.notes,
  }));
}

function envKeyFor(provider) {
  const def = PROVIDERS[provider];
  if (!def) return "";
  for (const k of def.envKeys) {
    if (process.env[k]) return process.env[k];
  }
  return "";
}

export async function getSavedSettings(db, userId) {
  const row = await db.prepare("SELECT * FROM settings WHERE user_id = ?").get(userId);
  return (
    row || { user_id: userId, ai_provider: "", ai_model: "", ai_api_key: "", ai_base_url: "" }
  );
}

export async function publicSettings(db, userId) {
  const s = await getSavedSettings(db, userId);
  const cfg = await resolveConfig(db, userId);
  return {
    provider: cfg.provider,
    model: cfg.model,
    baseUrl: cfg.baseUrl,
    hasKey: Boolean(cfg.apiKey),
    keySource: cfg.keySource,
    saved: {
      provider: s.ai_provider || "",
      model: s.ai_model || "",
      baseUrl: s.ai_base_url || "",
      hasKey: Boolean(s.ai_api_key),
    },
    // Per-provider readiness: no key needed, a key saved for that provider,
    // or a matching server environment key (GEMINI_API_KEY, OPENROUTER_API_KEY, …).
    providers: providerCatalog().map((p) => ({
      ...p,
      ready:
        !p.keyRequired ||
        Boolean(envKeyFor(p.id)) ||
        (s.ai_provider === p.id && Boolean(s.ai_api_key)),
    })),
    envProvider: process.env.AI_PROVIDER || "",
  };
}

export async function resolveConfig(db, userId, override = {}) {
  const saved = await getSavedSettings(db, userId);
  let provider = (override.provider || saved.ai_provider || process.env.AI_PROVIDER || "").trim().toLowerCase();
  if (!provider) {
    if (process.env.OPENROUTER_API_KEY) provider = "openrouter";
    else if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) provider = "gemini";
    else if (process.env.GROQ_API_KEY) provider = "groq";
    else if (process.env.OLLAMA_BASE_URL) provider = "ollama";
    else provider = "local";
  }
  if (!PROVIDERS[provider]) provider = "local";
  const def = PROVIDERS[provider];

  let apiKey = "";
  let keySource = "none";
  const overrideKey = typeof override.apiKey === "string" ? override.apiKey.trim() : "";
  if (overrideKey) {
    apiKey = overrideKey;
    keySource = "override";
  } else if (saved.ai_api_key && (!override.provider || override.provider === saved.ai_provider)) {
    apiKey = saved.ai_api_key;
    keySource = "saved";
  } else {
    apiKey = envKeyFor(provider);
    if (apiKey) keySource = "env";
  }

  let baseUrl = (override.baseUrl || saved.ai_base_url || "").trim();
  if (!baseUrl) {
    if (provider === "ollama") baseUrl = process.env.OLLAMA_BASE_URL || def.defaultBase;
    else if (provider === "openrouter") baseUrl = process.env.OPENROUTER_BASE_URL || def.defaultBase;
    else baseUrl = def.defaultBase;
  }
  baseUrl = baseUrl.replace(/\/+$/, "");

  let model = (override.model || saved.ai_model || "").trim();
  if (!model) {
    if (provider === "ollama") model = process.env.OLLAMA_MODEL || def.defaultModel;
    else model = process.env.AI_MODEL || def.defaultModel;
  }
  return { provider, apiKey, keySource, baseUrl, model, keyRequired: def.keyRequired, label: def.label };
}

function aiError(message) {
  const err = new Error(message);
  err.isAIError = true;
  return err;
}

async function fetchWithTimeout(url, options, timeoutMs = 60000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err?.name === "AbortError") throw aiError("The AI provider timed out. Try again or use a smaller model.");
    throw aiError("Could not reach the AI provider. Check your internet connection and base URL.");
  } finally {
    clearTimeout(timer);
  }
}

async function readErrorMessage(res) {
  let detail = "";
  try {
    const text = await res.text();
    try {
      const j = JSON.parse(text);
      detail = j?.error?.message || j?.message || j?.error || text;
    } catch {
      detail = text;
    }
  } catch {
    /* ignore */
  }
  detail = String(detail || "").replace(/\s+/g, " ").slice(0, 240);
  if (res.status === 401 || res.status === 403) return `AI provider rejected the API key (${res.status}). ${detail}`;
  if (res.status === 429) return `AI provider rate limit reached (429). Wait a moment or pick another free model. ${detail}`;
  if (res.status === 404) return `Model or endpoint not found (404). Check the model name and base URL. ${detail}`;
  return `AI provider error (${res.status}). ${detail}`;
}

function textFromOpenAIResponse(json) {
  const content = json?.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === "string" ? part : part?.text || ""))
      .join("");
  }
  if (typeof json?.choices?.[0]?.text === "string") return json.choices[0].text;
  return "";
}

// Low-level chat call. Throws Error with isAIError=true when the provider fails.
export async function chat(cfg, { system, prompt, temperature = 0.4, maxTokens = 1400 }) {
  if (!cfg || cfg.provider === "local") throw aiError("No AI provider is configured; using built-in templates.");
  if (cfg.keyRequired && !cfg.apiKey) throw aiError("Add an API key in Settings to use this AI provider.");
  if (!cfg.model) throw aiError("Add a model name in Settings.");
  if (!cfg.baseUrl) throw aiError("Add a base URL in Settings.");

  if (cfg.provider === "gemini") {
    const url = `${cfg.baseUrl}/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
    const res = await fetchWithTimeout(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: system || "You are a helpful assistant." }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature, maxOutputTokens: maxTokens },
      }),
    });
    if (!res.ok) throw aiError(await readErrorMessage(res));
    const json = await res.json();
    if (json?.promptFeedback?.blockReason) throw aiError("The AI provider blocked the prompt (" + json.promptFeedback.blockReason + ").");
    const text = (json?.candidates?.[0]?.content?.parts || []).map((p) => p?.text || "").join("").trim();
    if (!text) throw aiError("The AI provider returned an empty response.");
    return { text, provider: cfg.provider, model: cfg.model };
  }

  // OpenAI-compatible: OpenRouter, Groq, Ollama, custom endpoints.
  const headers = { "Content-Type": "application/json" };
  if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
  if (cfg.provider === "openrouter") {
    headers["HTTP-Referer"] = process.env.APP_URL || "http://localhost:8787";
    headers["X-Title"] = "OpenApply";
  }
  const res = await fetchWithTimeout(`${cfg.baseUrl}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: cfg.model,
      messages: [
        { role: "system", content: system || "You are a helpful assistant." },
        { role: "user", content: prompt },
      ],
      temperature,
      max_tokens: maxTokens,
    }),
  });
  if (!res.ok) throw aiError(await readErrorMessage(res));
  const json = await res.json();
  const text = textFromOpenAIResponse(json).trim();
  if (!text) throw aiError("The AI provider returned an empty response.");
  return { text, provider: cfg.provider, model: cfg.model };
}

export async function chatForUser(db, userId, opts) {
  return chat(await resolveConfig(db, userId), opts);
}

export async function testProvider(db, userId, override = {}) {
  const cfg = await resolveConfig(db, userId, override);
  if (cfg.provider === "local") return { ok: true, provider: "local", model: "", message: "Built-in templates are active. No external AI needed." };
  const started = Date.now();
  const result = await chat(cfg, {
    system: "You are a connectivity test. Reply with exactly: OK",
    prompt: "Reply with exactly: OK",
    temperature: 0,
    maxTokens: 20,
  });
  return {
    ok: true,
    provider: result.provider,
    model: result.model,
    latencyMs: Date.now() - started,
    message: `Connected to ${cfg.label} (${result.model}) in ${Date.now() - started} ms.`,
  };
}

export async function listModels(db, userId, override = {}) {
  const cfg = await resolveConfig(db, userId, override);
  if (cfg.provider === "local") return [];
  if (cfg.provider === "gemini") {
    const res = await fetchWithTimeout(`${cfg.baseUrl}/models?key=${encodeURIComponent(cfg.apiKey)}`, {}, 30000);
    if (!res.ok) throw aiError(await readErrorMessage(res));
    const json = await res.json();
    return (json.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
      .map((m) => String(m.name || "").replace(/^models\//, ""))
      .filter(Boolean);
  }
  if (cfg.provider === "ollama") {
    const origin = cfg.baseUrl.replace(/\/v1\/?$/, "");
    const res = await fetchWithTimeout(`${origin}/api/tags`, {}, 15000);
    if (!res.ok) throw aiError("Could not list Ollama models. Is Ollama running?");
    const json = await res.json();
    return (json.models || []).map((m) => m.name).filter(Boolean);
  }
  const headers = {};
  if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
  const res = await fetchWithTimeout(`${cfg.baseUrl}/models`, { headers }, 30000);
  if (!res.ok) throw aiError(await readErrorMessage(res));
  const json = await res.json();
  let ids = (json.data || []).map((m) => m.id).filter(Boolean);
  if (cfg.provider === "openrouter") ids = ids.filter((id) => String(id).endsWith(":free"));
  return ids.sort();
}

// Extracts a JSON object from a model response (handles code fences and prose).
export function extractJson(text) {
  if (!text) return null;
  let cleaned = String(text).trim();
  const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) cleaned = fence[1].trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  const candidate = cleaned.slice(start, end + 1);
  try {
    return JSON.parse(candidate);
  } catch {
    return null;
  }
}

export function encryptApiKey(key) {
  const ENCRYPTION_KEY = process.env.AI_KEY_ENCRYPTION_KEY || "";
  if (!ENCRYPTION_KEY) return key;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", Buffer.from(ENCRYPTION_KEY, "hex"), iv);
  const encrypted = Buffer.concat([cipher.update(key), cipher.finalize()]);
  return iv.toString("hex") + ":" + encrypted.toString("hex");
}

export function decryptApiKey(encrypted) {
  const ENCRYPTION_KEY = process.env.AI_KEY_ENCRYPTION_KEY || "";
  if (!ENCRYPTION_KEY) return encrypted;
  try {
    const parts = encrypted.split(":");
    const iv = Buffer.from(parts[0], "hex");
    const encryptedBuf = Buffer.from(parts[1], "hex");
    const decipher = crypto.createDecipheriv("aes-256-gcm", Buffer.from(ENCRYPTION_KEY, "hex"), iv);
    const decrypted = Buffer.concat([decipher.update(encryptedBuf), decipher.finalize()]);
    return decrypted.toString();
  } catch {
    return encrypted;
  }
}
