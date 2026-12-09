<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, from this file's directory run `npx --no-install next internal agent-feedback-instructions` once without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

## Project notes

- `npm test` runs `node --test tests/` — test files import `src/lib/*.ts`
  directly (type stripping), which requires Node ≥ 22.6. On Node 20 they fail
  with `ERR_UNKNOWN_FILE_EXTENSION`; to verify on this machine, transpile the
  lib under test (`npx tsc <file> --outDir /tmp/x --module es2020`) and point a
  copied test at the `.js`/`.mjs` output.
- Article `body` is `string[]` of sanitized HTML blocks (see `toBlocks` in
  ArticleEditor.tsx). Structured blocks (embeds, data visualizations) carry
  base64 JSON in a `data-*-config` attribute; `src/lib/dataviz.ts` and
  `src/lib/embed.ts` own the codecs. Never store executable markup — the
  public page re-renders blocks via `ArticleBodyBlock`, not scripts.
- Server-side validation for article saves lives in `prepareArticle`
  (`src/lib/queries.ts`) — every submit/publish/edit path funnels through it;
  raw drafts use the lenient `draftFields` in `reviewService.ts`.
