import type { WriterTier } from "../types";

// The level is set when a code is made and decides which AI writes the resume.
export const WRITER_LEVELS: ReadonlyArray<{ id: WriterTier; label: string; detail: string }> = [
  { id: "writer", label: "Writer AI", detail: "Free, on Cloudflare Workers AI" },
  { id: "pro", label: "Pro", detail: "Claude Haiku" },
  { id: "premium", label: "Premium", detail: "Claude Sonnet" }
];

export function writerLevel(tier: WriterTier | undefined) {
  return WRITER_LEVELS.find((level) => level.id === tier) || WRITER_LEVELS[0];
}
