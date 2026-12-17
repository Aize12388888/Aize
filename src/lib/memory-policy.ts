import { z } from "zod";
import type { MemoryCategory } from "./types";

export const memoryCandidateSchema = z.object({
  category: z.enum(["preference", "profile", "project", "instruction"]),
  content: z.string().trim().min(2).max(400),
  confidence: z.number().min(0).max(1),
});

export const memoryExtractionSchema = z.object({
  memories: z.array(memoryCandidateSchema).max(5).default([]),
});

export type MemoryCandidate = z.infer<typeof memoryCandidateSchema>;

const sensitivePatterns = [
  /\b(?:password|passwd|secret|api[\s_-]?key|access[\s_-]?token)\b/i,
  /(?:密码|密钥|口令|访问令牌|身份证号|银行卡|信用卡|验证码)\s*[:：=]?\s*\S+/i,
  /\bsk-[a-zA-Z0-9_-]{10,}\b/,
  /\b\d{16,19}\b/,
];

const transientPatterns = [
  /^(?:今天|现在|刚才|这次|本次).{0,12}(?:心情|天气|时间|日期)/,
  /\b(?:today|right now|this time)\b/i,
];

export function normalizeMemory(content: string): string {
  return content
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, "")
    .slice(0, 500);
}

export function isSensitiveMemory(content: string): boolean {
  return sensitivePatterns.some((pattern) => pattern.test(content));
}

export function shouldStoreMemory(candidate: MemoryCandidate): boolean {
  if (candidate.confidence < 0.8) return false;
  if (candidate.content.length < 3) return false;
  if (isSensitiveMemory(candidate.content)) return false;
  if (transientPatterns.some((pattern) => pattern.test(candidate.content))) {
    return false;
  }
  return true;
}

export function dedupeMemories(
  candidates: MemoryCandidate[],
  existing: { category: MemoryCategory; content: string }[],
): MemoryCandidate[] {
  const seen = new Set(
    existing.map((item) => `${item.category}:${normalizeMemory(item.content)}`),
  );
  return candidates.filter((candidate) => {
    const key = `${candidate.category}:${normalizeMemory(candidate.content)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

