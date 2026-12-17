import type { Source } from "./types";

export function citationIdsInText(text: string): string[] {
  return Array.from(new Set(text.match(/\[S\d+\]/g) || [])).map((value) =>
    value.slice(1, -1),
  );
}

export function cleanInvalidCitations(text: string, sources: Source[]): string {
  const allowed = new Set(sources.map((source) => source.id));
  return text.replace(/\[S(\d+)\]/g, (match, number) => {
    return allowed.has(`S${number}`) ? match : "";
  });
}

export function selectUsedSources(text: string, sources: Source[]): Source[] {
  const used = new Set(citationIdsInText(text));
  const selected = sources.filter((source) => used.has(source.id));
  return selected.length ? selected : sources;
}

export function toCitationMap(sources: Source[]): Record<string, Source> {
  return Object.fromEntries(sources.map((source) => [source.id, source]));
}

