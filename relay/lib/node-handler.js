import { handleRelay } from "./handler.js";
export default async function nodeHandler(req, res) {
  const chunks = [];
  let size = 0;
  if (req.body !== undefined) {
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.from(typeof req.body === "string" ? req.body : JSON.stringify(req.body));
    if (body.length > 524288) { res.statusCode = 413; res.end(); return; }
    chunks.push(body);
  } else for await (const chunk of req) {
    size += chunk.length;
    if (size > 524288) { res.statusCode = 413; res.end(); return; }
    chunks.push(chunk);
  }
  const response = await handleRelay(new Request("https://relay.local" + req.url, {
    method: req.method, headers: req.headers,
    ...(req.method === "POST" ? { body: Buffer.concat(chunks) } : {}),
  }));
  res.statusCode = response.status;
  response.headers.forEach((value, name) => res.setHeader(name, value));
  if (response.body) {
    for await (const chunk of response.body) {
      if (!res.write(chunk)) await new Promise(resolve => res.once("drain", resolve));
    }
  }
  res.end();
}
