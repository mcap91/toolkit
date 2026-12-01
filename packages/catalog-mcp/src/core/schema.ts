// packages/catalog-mcp/src/core/schema.ts
import { z } from 'zod';

export const CATEGORIES = [
  'skill',
  'hook',
  'plugin',
  'mcp-server',
  'agent-pattern',
  'cli-tool',
  'framework',
  'skill-generator',
  'meta-skill',
  'reference',
] as const;

export type Category = (typeof CATEGORIES)[number];

// Entry provenance: where a catalog entry's content came from.
export const ENTRY_SOURCES = ['instagram', 'reddit', 'x', 'web', 'text', 'unknown'] as const;
export type EntrySource = (typeof ENTRY_SOURCES)[number];

type DerivableSource = Exclude<EntrySource, 'text' | 'unknown'>;

// Host -> entry source. Matches the bare domain or any subdomain (www., old., m., ...).
const SOURCE_HOSTS: { domains: string[]; source: DerivableSource }[] = [
  { domains: ['instagram.com'], source: 'instagram' },
  { domains: ['reddit.com', 'redd.it'], source: 'reddit' },
  { domains: ['x.com', 'twitter.com'], source: 'x' },
];

function hostOrSubdomain(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

/**
 * Deterministic entry-source derivation from a `source_url`. No `source_url` -> 'text'.
 * Any other host (including an unparseable url) -> 'web'. Never derives 'unknown' — that value
 * is legacy-only and is never the output of this function.
 */
export function deriveSource(sourceUrl?: string): EntrySource {
  if (!sourceUrl) return 'text';
  let hostname: string;
  try {
    hostname = new URL(sourceUrl).hostname.toLowerCase();
  } catch {
    return 'web';
  }
  for (const { domains, source } of SOURCE_HOSTS) {
    if (domains.some((d) => hostOrSubdomain(hostname, d))) return source;
  }
  return 'web';
}

// Schema v2: exactly 15 fields, the public entry contract in catalog/template.md.
// `decision_status`, `workflows`, `install` and `supersedes` are retired (lint.ts RETIRED_FIELDS);
// the catalog records what a tool is, not an adoption decision. `source_url` is optional here —
// lint enforces it is set when `source` is instagram/reddit/x/text (provenance, not schema shape).
export const entrySchema = z
  .object({
    name: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Must be kebab-case'),
    title: z.string().min(1),
    url: z.string().url().optional(),
    source_url: z.string().url().optional(),
    source: z.enum(ENTRY_SOURCES),
    category: z.enum(CATEGORIES),
    summary: z.string().min(1),
    tags: z.array(z.string()).min(1),
    topics: z.array(z.string()).default([]),
    related: z.array(z.string()).default([]),
    overlaps: z.array(z.string()).optional(),
    acquired: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    reviewed: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    license: z.string().optional(),
    security_flags: z.array(z.string()).optional(),
  })
  .strict();

export type CatalogEntry = z.infer<typeof entrySchema>;

export const configSchema = z.object({
  // Semantic rescue is off by default until proven; the lexical
  // sweep is unaffected either way.
  semantic_search: z.boolean().default(false),
});

export type CatalogConfig = z.infer<typeof configSchema>;

export const dirSchema = z.object({
  dir: z.string().optional().describe('Target repo directory (auto-resolved if omitted)'),
});

