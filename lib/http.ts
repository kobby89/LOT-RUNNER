export class RequestBodyError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
  }
}

export async function readJson<T = unknown>(req: Request, maxBytes = 50_000): Promise<T> {
  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new RequestBodyError("Request body is too large.", 413);
  if (!req.body) throw new RequestBodyError("Malformed request body.", 400);

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxBytes) {
      await reader.cancel();
      throw new RequestBodyError("Request body is too large.", 413);
    }
    chunks.push(value);
  }

  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const text = new TextDecoder().decode(body);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new RequestBodyError("Malformed request body.", 400);
  }
}
