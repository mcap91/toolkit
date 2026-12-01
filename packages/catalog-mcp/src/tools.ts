// packages/catalog-mcp/src/tools.ts
import { z } from 'zod';
import { dirSchema } from './core/schema.js';
import { resolveDir, loadConfig } from './core/config.js';
import { rebuildCatalogIndexes } from './core/rebuild-indexes.js';
import { lint } from './core/lint.js';
import { existsSync } from 'node:fs';
import { runCatalogEmbedder, venvPythonPath, codeRoot } from './core/embedder-subprocess.js';

export interface ToolDef {
  name: string;
  description: string;
  inputSchema: z.ZodType;
  handler: (input: Record<string, unknown>) => Promise<unknown>;
}

export const tools: ToolDef[] = [
  {
    name: 'index',
    description: 'Regenerate catalog/index.md from all entry files',
    inputSchema: dirSchema.extend({
      format: z.enum(['full', 'category']).default('full'),
    }),
    handler: async (input) => {
      const dir = resolveDir(input.dir as string | undefined);
      return rebuildCatalogIndexes({
        dir,
        format: input.format as 'full' | 'category',
      });
    },
  },
  {
    name: 'lint',
    description: 'Validate entry frontmatter against the catalog schema',
    inputSchema: dirSchema.extend({
      files: z.array(z.string()).optional(),
      fix: z.boolean().default(false),
    }),
    handler: async (input) => {
      const dir = resolveDir(input.dir as string | undefined);
      const { results, taxonomy } = await lint({
        dir,
        files: input.files as string[] | undefined,
        fix: input.fix as boolean,
      });
      const hasErrors = results.some((r) => r.errors.length > 0);
      return { results, taxonomy, clean: !hasErrors };
    },
  },
  {
    name: 'search',
    description: 'Survey search over catalog entries. Returns EVERY entry lexically matching your terms (word-prefix match, uncapped) with per-term hit counts. Expand your query into synonyms and related terms (e.g. "ocr" -> ["ocr", "text extraction", "document to markdown", "handwriting recognition"]) and pass them as terms; omitting terms treats the whole query as one all-tokens-must-match lookup term. Response reports per-term hit counts (swept_terms) and lexical_total — lexical_total 0 means an honest miss. semantic_n is accepted and ignored unless semantic_search is true in catalog/config.json. Filters: category.',
    inputSchema: dirSchema.extend({
      query: z.string().max(2000),
      terms: z.array(z.string().min(1).max(200)).max(50).optional(),
      semantic_n: z.number().int().min(1).max(50).default(10),
      category: z.string().optional(),
    }),
    handler: async (input) => {
      const dir = resolveDir(input.dir as string | undefined);
      // The venv lives in the code checkout, not whatever catalog dir `dir` resolved
      // to (e.g. an out-of-repo CATALOG_ROOT) — `--dir` below still targets the catalog data.
      const venvPython = venvPythonPath(codeRoot());
      if (!existsSync(venvPython)) {
        return {
          // The lexical sweep also runs in this venv, so a missing venv is not
          // a "semantic unavailable" condition — it takes lexical search down too.
          error: `catalog search unavailable: embedder venv missing at ${venvPython}; the lexical sweep runs in it too. Run: cd packages/catalog-embedder && uv venv && uv pip install -r requirements.txt`,
        };
      }

      const query = input.query as string;
      const terms = (input.terms as string[] | undefined) ?? [];
      const semantic_n = input.semantic_n as number;
      const category = input.category as string | undefined;
      // semantic_search defaults to false; an unreadable
      // config.json is treated as off too, per the same default.
      const config = await loadConfig(dir).catch(() => ({ semantic_search: false }) as { semantic_search: boolean });
      const semanticSearch = config.semantic_search;

      const { stdout, stderr, code } = await runCatalogEmbedder(venvPython, [
        'search',
        '--query', query,
        '--dir', dir,
        ...terms.flatMap((t) => ['--term', t]),
        '--semantic-n', String(semantic_n),
        ...(category ? ['--category', category] : []),
        ...(semanticSearch ? [] : ['--no-semantic']),
      ]);

      if (code !== 0) {
        return { error: 'Search failed', stderr };
      }

      try {
        return JSON.parse(stdout);
      } catch {
        return { error: 'Failed to parse search output', stdout: stdout.slice(0, 500) };
      }
    },
  },
];
