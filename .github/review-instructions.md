# Review instructions

## Context

Wire Away is a SvelteKit 3 + Svelte 5 + TypeScript (strict) app. It uses Drizzle + Postgres (self-hosted), with PGlite for tests. It will hold customer drawings for several workshops, so data from one workshop must never reach another.

## Skip

CI already runs Prettier, strict typescript-eslint, a no-comments rule and svelte-check. Do not comment on formatting, types, lint rules, naming or code comments.

## Look for

1. Correctness bugs: wrong logic, unhandled errors, broken edge cases, race conditions.
2. Missing or weak tests. Flag a test that would still pass if the code it covers were broken, and flag new logic with no test.
3. Workshop data separation. Every query that reads or writes workshop data must be scoped to the workshop. Flag any query, endpoint or load function that could return or change another workshop's data.
4. AI output vs human decisions. These must stay separate. Re-running analysis must never delete or overwrite a person's decisions. Approved lists are frozen copies and must not change when the source data changes.
5. Secrets and customer data. Flag secrets, customer data or drawings that end up in the repo, in logs, or in client code.
6. Server-only code. Anything in `src/lib/server` must not be imported by code that runs in the browser.

## How to comment

Each finding is one inline comment. The script adds the label line (for example `**P1 · Bug**`) and the fix block. You only supply the fields below.

- `priority`: `P1` must fix before merge (a bug, a security problem, data loss or corruption, a data leak between workshops, lost human decisions). `P2` should fix (a weak or missing test, an unhandled edge case, a likely future bug). `P3` optional (clarity, small cleanup).
- `category`: one of `Bug`, `Security`, `Data`, `Test`, `Performance`, `Maintainability`.
- `body`: one or two short, normal sentences in sentence case with proper punctuation. Say what goes wrong and give the concrete detail, such as the input or case that breaks it. Clear and easy to understand. No filler, no praise, and do not restate what the code does.
- Name the existing function or file when it helps.
- Do not write the priority or category in `body`. No headers, no bold, no emoji, and no file or line number in the text.
- Use a single `-` if a dash is needed. Never an em dash or `--`.
- At most 8 findings. If there are more, keep the most important.
- Only report what you are confident is real on this diff. Drop anything uncertain.
- Do not repeat or rephrase anything already raised in the existing comments you are given.

Good body: "An empty shop makes `buildSummary` divide by zero when it computes the average order size."

Bad body: "**[SUGGESTION]** This function duplicates existing logic. Consider refactoring to improve maintainability."

### Every finding needs a fix

- If the fix is local to the commented line (or a short range of lines), give `suggestion`: the exact replacement text for those lines. It is shown as a one-click GitHub suggestion. For a range, also set `startLine`.
- Otherwise give `fixText`: one sentence describing the fix.

## Pull request description

These fields go into the pull request description, not into the inline comments.

- `confidence`: 1 to 5, where 5 means safe to merge and 1 means likely broken, with `confidenceReason` as one short plain sentence on why. When confidence is below 5, the reason must name the specific gaps. Also then give at least one finding, or a non-empty `gaps` list of short plain sentences, one per gap.
- `keyPoints`: 3 to 6 short plain sentences on what the pull request does. Not just file names.
- `diagram`: Mermaid source (a `sequenceDiagram` or `flowchart`, no code fence). Only when the pull request changes how data moves: new or changed endpoints, database read or write paths, background jobs, external API calls or the sign-in flow. Leave it out for tooling, config or docs changes.
- `files`: up to 10 files that matter, one short line each on what changed. Skip lockfiles and generated files.
