# Commit and push changes

Follow these steps in order. Each section is a gate — don't move to the next until it passes.

---

## 1. Save project-progress memory

Before anything else, update `~/.claude/projects/-Users-amikapoo-genai-vercel-my-ai-dashboard/memory/project-progress.md` with:
- What was done in this session (feature name, date `YYYY-MM-DD`, key files changed)
- What comes next (from ROADMAP)
- Any open questions or unfinished wiring

This ensures the next session picks up where this one left off.

---

## 2. Update ROADMAP.md

Open `ROADMAP.md` and:
- Move any features that landed in this session from `📋 Planned` to `✅ Implemented`
- Keep the descriptions accurate — update them if the implementation differed from the plan
- Add any new Planned items that came up during the session

---

## 3. Update README.md

Open `README.md` and add or update:
- **Features** section — new capabilities in plain English
- **Tools** table — new tools with description and API required
- **Tech Stack** table — new SDKs or services
- **Environment variables** block — new env vars with a short comment
- **IAM** policy snippet — if new AWS permissions were added
- **Project Structure** — new files and directories with a one-line description

---

## 4. Check for a running dev server

```bash
ps aux | grep "next dev" | grep -v grep
```

If `next dev` is running, **do not run `npm run build`**. That would clobber `.next/` and break the dev server on reload. Use `npx tsc --noEmit` to type-check instead.

---

## 5. Type-check

```bash
npx tsc --noEmit
```

**Must pass with zero errors** before staging anything. Errors under `.next/types/` for routes that no longer exist are stale — ignore those only. Fix everything else.

---

## 6. Run tests (if they exist)

This project uses **Vitest** for unit tests.

```bash
npx vitest run
```

If the `vitest` package is not installed, skip this step and note it in the commit message body.

### Setting up Vitest (first time)

```bash
npm install --save-dev vitest @vitest/coverage-v8
```

Add to `package.json` scripts:
```json
"test": "vitest run",
"test:watch": "vitest",
"test:coverage": "vitest run --coverage"
```

Create `vitest.config.ts` at the project root:
```ts
import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, '.') },
  },
});
```

### What to test

Write tests in `__tests__/` or co-locate as `*.test.ts` files. Good candidates:
- **Pure utility functions** (`lib/sanitize.ts`, `lib/guardrail.ts` verdict parsing, `lib/models.ts` helpers) — test directly with no mocks
- **Tool `execute` functions** — mock `fetch` or the AWS client; test the happy path and error branches
- **`retrieveChunks`** in `lib/bedrock-kb.ts` — mock `BedrockAgentRuntimeClient.send` and verify filter logic

Example for `sanitize.ts`:
```ts
import { sanitizeInfraText } from '../lib/sanitize';

test('strips S3 URIs', () => {
  expect(sanitizeInfraText('stored at s3://my-bucket/sessions/abc/file.pdf'))
    .toBe('stored at [redacted]');
});
```

---

## 7. Inspect staged changes

**Never use `git add .` or `git add -A`.** Add files explicitly by name.

```bash
git status
git diff --stat HEAD
```

Check for:
- `.env.local` or any file with real secrets → **abort** if present
- Files under `.claude/` other than `.claude/skills/` → **abort**
- Unintended files (build artefacts, OS files) → exclude them

Stage explicit paths:
```bash
git add lib/sanitize.ts app/api/chat/route.ts ...
```

After staging, verify what's included:
```bash
git diff --cached --name-only
```

---

## 8. Write the commit message

Format:
```
<type>: <short subject line>

- <what changed and why, bullet 1>
- <what changed and why, bullet 2>
...

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
```

Conventional prefix: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`.

For a session that spans multiple concerns, use the dominant one as the prefix and list all changes in the body.

Pass the message via HEREDOC to preserve formatting:
```bash
git commit -m "$(cat <<'EOF'
feat: short subject

- Changed X because Y
- Added Z to fix W

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## 9. Push

```bash
git push origin <branch>
```

Verify the push succeeded (exit code 0, no errors). Never force-push to `main`.

---

## 10. Provide the PR compare link

The project does not have the GitHub CLI installed. Give the owner this link:

```
https://github.com/Amitk3004/agent-forge/compare/main...<branch>?expand=1
```

Plus a ready-to-paste PR title and description:
- **Summary** — 2-3 bullets on what changed
- **Setup required** — new env vars, IAM permissions, AWS console steps
- **Testing** — what to verify manually

End the PR description with:
```
🤖 Generated with [Claude Code](https://claude.com/claude-code)
```
