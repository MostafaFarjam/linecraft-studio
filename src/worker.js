const MAX_BYTES = 15 * 1024 * 1024;
const json = (body, status = 200) => Response.json(body, { status });

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/status")
      return json({ ready: Boolean(env.VLLM_BASE_URL && env.ACCESS_CODE) });
    if (pathname !== "/api/generate") return env.ASSETS.fetch(request);
    if (request.method !== "POST") return json({ error: "Only POST is allowed." }, 405);
    // Without ACCESS_CODE anyone could spend your GPU, so it is mandatory.
    if (!env.VLLM_BASE_URL || !env.ACCESS_CODE)
      return json({ error: "The model server is not configured (VLLM_BASE_URL and ACCESS_CODE)." }, 503);
    if (request.headers.get("x-access-code") !== encodeURIComponent(env.ACCESS_CODE))
      return json({ error: "Wrong access code." }, 401);
    if (Number(request.headers.get("content-length")) > MAX_BYTES)
      return json({ error: "The image is too large." }, 413);

    const body = await request.json().catch(() => null);
    if (!body?.image?.startsWith("data:image/png;base64,") || body.image.length > MAX_BYTES)
      return json({ error: "Invalid image." }, 400);

    let upstream;
    try {
      upstream = await fetch(env.VLLM_BASE_URL.replace(/\/$/, "") + "/chat/completions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${env.VLLM_API_KEY || "EMPTY"}`,
        },
        body: JSON.stringify({
          model: env.MODEL_NAME || "Unlimited-SVG",
          messages: [{ role: "user", content: [
            { type: "image_url", image_url: { url: body.image } },
            { type: "text", text: "<image> SVG:" },
          ] }],
          temperature: Math.min(Math.max(Number(body.temperature) || 0, 0), 1),
          top_p: 1, top_k: 0, repetition_penalty: 1, max_tokens: 30000, stream: true,
        }),
        signal: request.signal,
      });
    } catch {
      return json({ error: "Could not reach the model server." }, 502);
    }
    if (!upstream.ok) return json({ error: `The model server returned error ${upstream.status}.` }, 502);
    return new Response(upstream.body, {
      headers: { "content-type": "text/event-stream", "cache-control": "no-store" },
    });
  },
};
