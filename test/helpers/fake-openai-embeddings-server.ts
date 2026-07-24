import { createServer, Server } from 'node:http';
import { deterministicEmbedding } from './deterministic-embedding';

interface EmbeddingsRequestBody {
  input: string | string[];
  encoding_format?: 'float' | 'base64';
}

/**
 * The `openai` SDK defaults every embeddings request to
 * `encoding_format: 'base64'` (a perf optimization — smaller payload,
 * client-side decodes it back to a `Float32Array`) whenever the caller
 * doesn't explicitly set it, which `OpenAiEmbeddingProviderService` doesn't.
 * A fake server that ignores this and returns a plain JSON number array
 * gets silently misinterpreted as base64 bytes client-side, producing a
 * garbage-length vector — this must match the SDK's own decode shape
 * (`Buffer.from(base64, 'base64')` reinterpreted as `Float32Array`) exactly.
 */
function encodeEmbeddingAsBase64(embedding: number[]): string {
  const buffer = Buffer.from(Float32Array.from(embedding).buffer);
  return buffer.toString('base64');
}

/**
 * Stands in for OpenAI's `/v1/embeddings` endpoint for the spawned worker
 * process (`jobs/embedding-worker/`) in e2e tests — the worker runs as a
 * genuine separate OS process (see `uploads.e2e-spec.ts`'s
 * `startWorkerProcess` note on why), so unlike the in-process API app it
 * can't take a `.overrideProvider()` substitute for `IEmbeddingProvider`.
 * Instead, point the worker process's `OPENAI_BASE_URL` env var at this
 * server — the `openai` SDK reads that env var as its base URL by default,
 * no production code changes needed. Only implements `/embeddings`: the
 * embedding worker never calls chat completions (only
 * `GenerateAnswerCommandHandler`, API-process-only, does).
 */
export function startFakeOpenAiEmbeddingsServer(): Promise<{
  server: Server;
  url: string;
}> {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      if (req.method !== 'POST' || !req.url?.includes('embeddings')) {
        res.writeHead(404).end();
        return;
      }

      let body = '';
      req.on('data', (chunk: Buffer) => {
        body += chunk.toString();
      });
      req.on('end', () => {
        const parsed = JSON.parse(body) as EmbeddingsRequestBody;
        const inputs = Array.isArray(parsed.input)
          ? parsed.input
          : [parsed.input];
        // Undefined `encoding_format` never actually reaches here in
        // practice — the SDK always fills in 'base64' client-side before
        // sending — but fall back to plain floats defensively if it ever did.
        const useBase64 = (parsed.encoding_format ?? 'base64') === 'base64';
        const data = inputs.map((text, index) => {
          const embedding = deterministicEmbedding(text);
          return {
            object: 'embedding',
            index,
            embedding: useBase64
              ? encodeEmbeddingAsBase64(embedding)
              : embedding,
          };
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            object: 'list',
            data,
            model: 'text-embedding-3-large',
            usage: { prompt_tokens: 0, total_tokens: 0 },
          }),
        );
      });
    });

    server.listen(0, () => {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        reject(new Error('Failed to bind fake OpenAI embeddings server'));
        return;
      }
      resolve({ server, url: `http://127.0.0.1:${address.port}/v1` });
    });
    server.on('error', reject);
  });
}
