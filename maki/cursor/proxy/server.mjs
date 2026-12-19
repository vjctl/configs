import http from "node:http";
import { Agent, Cursor } from "@cursor/sdk";

const send = (res, code, obj) => {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(obj));
};
const readBody = async (req) => {
  let s = "";
  for await (const c of req) s += c;
  return s ? JSON.parse(s) : {};
};
const text = (c) =>
  typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => p?.text ?? "").join("") : "";

// The SDK agent is stateless here, so flatten the transcript into one prompt.
const toPrompt = (messages = []) => {
  const m = messages.filter((x) => x.role !== "tool");
  if (m.length === 1) return text(m[0].content);
  return m.map((x) => `[${x.role}]\n${text(x.content)}`).join("\n\n");
};

async function models(res, key) {
  const list = await Cursor.models.list({ apiKey: key });
  send(res, 200, {
    object: "list",
    data: list.map((m) => ({ id: m.id, object: "model", owned_by: "cursor" })),
  });
}

async function chat(req, res, key) {
  const body = await readBody(req);
  const model = body.model || "auto";
  const id = "chatcmpl-" + Date.now();
  const chunk = (delta, finish = null) =>
    `data: ${JSON.stringify({
      id, object: "chat.completion.chunk", model,
      choices: [{ index: 0, delta, finish_reason: finish }],
    })}\n\n`;

  await using agent = await Agent.create({
    apiKey: key,
    model: { id: model },
    local: { cwd: process.cwd() },
  });
  if (res.destroyed) return;
  const run = await agent.send(toPrompt(body.messages));
  const cancel = () => {
    if (!res.writableEnded && run.supports("cancel")) void run.cancel().catch(() => {});
  };
  if (res.destroyed) return cancel();
  res.once("close", cancel);

  const stream = body.stream !== false;
  const startStream = () => res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
  });
  if (stream) {
    for await (const event of run.stream()) {
      if (event.type !== "assistant") continue;
      for (const block of event.message.content) {
        if (block.type !== "text") continue;
        if (!res.headersSent) startStream();
        res.write(chunk({ content: block.text }));
      }
    }
  }
  const result = await run.wait();
  if (result.status !== "finished") throw new Error(result.error?.message || `Cursor run ${result.status}`);
  if (stream) {
    if (!res.headersSent) startStream();
    res.write(chunk({}, "stop"));
    return res.end("data: [DONE]\n\n");
  }
  send(res, 200, {
    id, object: "chat.completion", model,
    choices: [{ index: 0, message: { role: "assistant", content: result.result || "" }, finish_reason: "stop" }],
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const key = req.headers.authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
    if (!key) return send(res, 401, { error: { message: "missing Cursor API key" } });
    if (req.method === "GET" && req.url === "/v1/models") return await models(res, key);
    if (req.method === "POST" && req.url === "/v1/chat/completions") return await chat(req, res, key);
    send(res, 404, { error: { message: "not found" } });
  } catch (e) {
    if (res.headersSent) return res.destroy();
    send(res, e?.status === 401 ? 401 : 502, { error: { message: String(e?.message || e) } });
  }
});

server.listen(0, "127.0.0.1", () => console.log(server.address().port));
