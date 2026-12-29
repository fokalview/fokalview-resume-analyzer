// AI provider settings shared by the resume review and the resume writer.
export function readAiConfig(env) {
  const apiKey = env.ARTIFICIAL_INTELLIGENCE_API_KEY || env.AI_API_KEY || env.OPENAI_API_KEY;
  const requestedProvider = env.ARTIFICIAL_INTELLIGENCE_PROVIDER || env.AI_PROVIDER;
  return {
    provider: (requestedProvider || (!apiKey && env.AI ? "cloudflare-workers-ai" : "openai")).toLowerCase(),
    apiKey,
    model:
      env.ARTIFICIAL_INTELLIGENCE_MODEL ||
      env.AI_MODEL ||
      env.OPENAI_MODEL ||
      "gpt-5.4-mini",
    baseUrl:
      env.ARTIFICIAL_INTELLIGENCE_BASE_URL ||
      env.AI_BASE_URL ||
      "https://api.openai.com/v1",
    workersAi: env.AI,
    cloudflareModel: env.CLOUDFLARE_AI_MODEL || "@cf/meta/llama-3.1-8b-instruct"
  };
}
