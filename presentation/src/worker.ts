interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface Ai {
  run(model: string, input: Record<string, unknown>): Promise<ReadableStream<Uint8Array>>;
}

interface Env {
  AI: Ai;
  ASSETS: { fetch(input: Request): Promise<Response> };
}

const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

const SYSTEM_PROMPT = `You are the stage assistant inside Tuan (Zura) Tran's slide deck about building "Memory Bank" — an agent-first platform — almost entirely by directing AI coding agents ("vibe-coding"). Answer in 2-4 short sentences, casual and confident, like a presenter improvising.

Key facts:
- Built in six evenings (Oct 14-19, 2026): 192 commits, 60 merged PRs, about $0.15 total model spend.
- Process: explore → delegate → verify. Every feature ran one loop: GitHub issue written like an acceptance test → branch → PR → real-browser/real-DB verification → merge.
- Wayfinder is the pre-build decision-mapping step: vague idea → destination → decision map → buildable plan. It produces decision tickets (Research / Prototype / Grill / Task).
- Poteto was the "chief of staff" experiment: a coordinator agent dispatching workers while Tuan reviews — built on InstaBox, Herdr, and Temporal.
- The product: Memory Bank compares a new client request with reviewed past-project evidence and returns a checked recommendation — REUSE / ADAPT / VERIFY, every claim linked to an exact source passage, a second independent review pass, and "cannot_be_established" is a valid answer.
- Lessons: some experiments failed — workers drifted (coordination), good plans still needed close review (context), polish and QA stayed human (quality).
- The motto: give agents a way of working — not just a task.`;

const cors = () => ({
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type",
});

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { headers: cors() });
    if (url.pathname !== "/api/chat" || request.method !== "POST") {
      return new Response("not found", { status: 404 });
    }

    let messages: ChatMessage[] = [];
    try {
      const body = (await request.json()) as { messages?: ChatMessage[] };
      messages = (body.messages ?? [])
        .filter((m) => m.role === "user" || m.role === "assistant")
        .slice(-10);
    } catch {
      return new Response("bad request", { status: 400 });
    }
    if (messages.length === 0) return new Response("bad request", { status: 400 });

    const stream = await env.AI.run(MODEL, {
      messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
      stream: true,
      max_tokens: 320,
    });

    return new Response(sseToText(stream), {
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-cache",
        ...cors(),
      },
    });
  },
};

// Workers AI streams SSE "data: {response: "..."}" lines — unwrap to plain text.
function sseToText(src: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const reader = src.getReader();
  const dec = new TextDecoder();
  const enc = new TextEncoder();
  let buf = "";
  return new ReadableStream({
    async pull(controller) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          reader.releaseLock();
          return;
        }
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (payload === "[DONE]") {
            controller.close();
            reader.cancel();
            return;
          }
          try {
            const j = JSON.parse(payload) as { response?: string };
            if (j.response) controller.enqueue(enc.encode(j.response));
          } catch {
            // partial JSON line — keep buffering
          }
        }
      }
    },
    cancel() {
      reader.cancel();
    },
  });
}
