import { config } from "./config.js";

const DEFAULT_MODELS = {
  groq: "openai/gpt-oss-20b",
  gemini: "gemini-3.8-flash",
  openrouter: "nvidia/nemotron-3.5-lightning:free",
};

function buildProviderChain() {
  const chain = [];
  const add = (provider, apiKey, model) => {
    if (!apiKey) return;
    if (chain.some((entry) => entry.provider === provider && entry.apiKey === apiKey)) return;
    chain.push({
      provider,
      apiKey,
      model: model || DEFAULT_MODELS[provider],
    });
  };

  if (config.llmApiKey && DEFAULT_MODELS[config.llmProvider]) {
    add(config.llmProvider, config.llmApiKey, config.llmModel);
  }
  add("groq", config.groqApiKey, config.llmProvider === "groq" ? config.llmModel : "");
  add("gemini", config.geminiApiKey, config.llmProvider === "gemini" ? config.llmModel : "");
  add("openrouter", config.openrouterApiKey, config.llmProvider === "openrouter" ? config.llmModel : "");
  return chain;
}

async function callOpenAICompatible({ url, apiKey, model, system, prompt, maxTokens, reasoningEffort }) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      max_tokens: Math.max(maxTokens, 450),
      ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
      messages: [
        ...(system ? [{ role: "system", content: system }] : []),
        { role: "user", content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
  const data = await res.json();
  return data?.choices?.[0]?.message?.content?.trim() || null;
}

async function callGemini({ apiKey, model, system, prompt, maxTokens }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: maxTokens },
    }),
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
}

export function hasConfiguredLlm() {
  return buildProviderChain().length > 0;
}

export async function complete({ system = "", prompt, maxTokens = 120 }) {
  const chain = buildProviderChain();
  if (!chain.length) return null;

  for (const target of chain) {
    try {
      let text = null;
      if (target.provider === "groq") {
        text = await callOpenAICompatible({
          url: "https://api.groq.com/openai/v1/chat/completions",
          apiKey: target.apiKey,
          model: target.model,
          system,
          prompt,
          maxTokens,
          reasoningEffort: target.model.includes("gpt-oss") ? "low" : undefined,
        });
      } else if (target.provider === "openrouter") {
        text = await callOpenAICompatible({
          url: "https://openrouter.ai/api/v1/chat/completions",
          apiKey: target.apiKey,
          model: target.model,
          system,
          prompt,
          maxTokens,
        });
      } else if (target.provider === "gemini") {
        text = await callGemini({
          apiKey: target.apiKey,
          model: target.model,
          system,
          prompt,
          maxTokens,
        });
      }
      if (text) return text;
    } catch {
      // Try next configured key/provider in chain.
    }
  }
  return null;
}
