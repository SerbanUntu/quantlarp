# Writing style

- Never write any emojis or decorative non-ASCII characters. Never use semicolons when writing prose (does not apply to semicolons required for code).
- Do not write comments explaining the code. The exceptions are concise, simple to read JSDoc-style docstrings at the top level of public components, classes, or functions that are used in other parts of the codebase. Aim for a one-sentence description, separated by a one-line break before the @param, @return, and @throws clauses.
- Do not use overly technical vocabulary when simpler to understand words suffice (both in variables and when writing docstrings).
- Use continental Europe conventions for units, time and date formats, etc. The exception is decimals (required format is `0.25`). The date format is `31/12/1999`.
- The implementation plan should never say something such as "this is out of scope for now". It is just a comprehensive list of how to implement everything. It doesn't care about when implementation is actually carried out.

# Contributing

- Do not stage or commit without explicitly being told so. When committing, never add "Co-Authored-By: Claude <noreply@anthropic.com>".
- Run `just format` and then `just check` from a Unix-compatible shell before finishing a feature to ensure CI will pass.
- Do NOT read or commit `.env.local` in the root of the project, as it contains actual environment variables.
- Do not write any tests (unit, integration, system, or otherwise), unless explicitly asked to do so.
  - Unit tests are in `test/unit/` and are named `*.test.ts`.
  - End-to-end tests are in `test/e2e/` and are named `*.spec.ts`.
- When you are adding a new provider and need an API key, write in the chat message that you need an API key and display all of the steps to obtain it, prefering free / cheap plans. Do not try to get an API key yourself.
- Do not update `AGENTS.md`, `CLAUDE.md` and `docs/*` unless explicitly asked. When updating them, keep the changes as small as possible, to not overwhelm the context of agents.
- When installing a new package, first check what the latest version older than 24h is, and install that. Don't rely on versions from memory, as they are likely outdated and vulnerable.
- The user plays the levels. Never reveal the mechanism of a level in chat, in `docs/`, or in file names, unless explicitly asked.
- Use classes and precise types, so that an invalid order, price or quantity cannot be created.
- All randomness in a market comes from its seed, so the same seed and orders always give the same result.
