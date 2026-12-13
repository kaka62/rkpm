import crypto from 'node:crypto';
import type { DocumentChunk } from '../shared/types.ts';

const EMBEDDING_DIM = 64;

/**
 * Deterministic hashed n-gram vector embedding (simulates pgvector embedding space).
 */
export function computeTextEmbedding(text: string): number[] {
  const vec = new Array<number>(EMBEDDING_DIM).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s.-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  for (let i = 0; i < tokens.length; i++) {
    const unigram = tokens[i];
    const hash1 = hashToBucket(unigram);
    vec[hash1.bucket] += hash1.sign * 1.0;

    if (i + 1 < tokens.length) {
      const bigram = `${tokens[i]}_${tokens[i + 1]}`;
      const hash2 = hashToBucket(bigram);
      vec[hash2.bucket] += hash2.sign * 1.35;
    }
  }

  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0));
  if (norm === 0) return vec;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

function hashToBucket(token: string): { bucket: number; sign: 1 | -1 } {
  const digest = crypto.createHash('sha256').update(token).digest();
  const bucket = digest.readUInt16BE(0) % EMBEDDING_DIM;
  const sign: 1 | -1 = digest[2] % 2 === 0 ? 1 : -1;
  return { bucket, sign };
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
  }
  return Number(dot.toFixed(4));
}

export function chunkDocumentText(text: string, maxChars = 420): string[] {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let buffer = '';

  for (const para of paragraphs) {
    if (buffer.length + para.length + 1 <= maxChars) {
      buffer = buffer ? `${buffer}\n${para}` : para;
    } else {
      if (buffer) chunks.push(buffer);
      if (para.length <= maxChars) {
        buffer = para;
      } else {
        for (let i = 0; i < para.length; i += maxChars) {
          chunks.push(para.slice(i, i + maxChars));
        }
        buffer = '';
      }
    }
  }
  if (buffer) chunks.push(buffer);
  return chunks.length ? chunks : [text.slice(0, maxChars)];
}

export function searchTenantChunks(
  chunks: DocumentChunk[],
  tenantId: string,
  query: string,
  topK = 4,
): Array<{ chunk: DocumentChunk; score: number }> {
  const queryVec = computeTextEmbedding(query);
  const tenantChunks = chunks.filter((c) => c.tenantId === tenantId);

  return tenantChunks
    .map((chunk) => ({
      chunk,
      score: cosineSimilarity(queryVec, chunk.embedding),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}
