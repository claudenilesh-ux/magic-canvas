# Integration checklist

Copy this table into your final report and fill the Status column with PASS / FAIL / BLOCKED / NOT RUN and the
evidence (command output, screenshot, HTTP status). Never mark a row PASS without running it.

## Before you start

- [ ] Read the host's `AGENTS.md`, `CLAUDE.md`, `docs/context/*` and the UI contract for where the tutor goes.
- [ ] On the branch the user named; `git status` clean or only the user's own changes (leave those alone).
- [ ] In rive-svg-demo: `npm run check` and `npx tsc --noEmit -p .` pass. Note the commit you copy from.
- [ ] Ask the user: placement (own route vs editor panel), endpoint host (Next vs Express), any new dependency.

## Acceptance

| ID | Requirement | How | Status |
|----|-------------|-----|--------|
| I1 | Host typecheck unchanged | host typecheck (e.g. `npx nx typecheck next-app`) — same result as before your change | |
| I2 | Host lint unchanged | `npx nx lint next-app` | |
| I3 | Host build passes | `npx nx build next-app` | |
| I4 | Host tests unchanged | `npx nx test <project>` for projects you touched or that import the lib | |
| I5 | Only additive edits | `git status` / `git diff --stat`: new files + the `tsconfig.base.json` paths entry (+ anything the user approved) | |
| I6 | No secrets in the diff | `git diff` contains placeholders only; `.env.local` untracked | |
| I7 | Lesson draws in the host | sign in, ask "Explain 9 AI Engineering Concepts": 9 cards, animations, camera follows then zooms out | |
| I8 | Reload restores board and chat | reload the page / restart the app | |
| I9 | Endpoint rejects signed-out calls | `curl -X POST <host>/api/tutor/lesson -d '{"question":"hi"}'` without a session → 401/404, not a stream | |
| I10 | Bad input rejected | signed in, 600-char question → 400 `{error}` | |
| I11 | Existing pages still work | open the host's main pages (e.g. `/editor`), sign-in flow | |
| I12 | Per-user storage | two accounts in one browser/device do not see each other's board (`storeKey` per user) | |
| I13 | RN only: drawing parity | screenshots of the same lesson on web and device; dashed lines, text centring, icons, all 9 recipes | |
| I14 | RN only: voice and picture | record a question, attach a picture, steps read aloud with voice on | |

## Before you finish

- [ ] No commit, push or deploy unless the user said so for this task.
- [ ] Report deferred items honestly: rate limit (if not added), editor-panel placement awaiting UI approval,
      RN editing tools (if only view mode was built).
- [ ] If you changed tutor source, make the same change in rive-svg-demo (with `npm run check` green) so the next copy
      does not lose it, and add a line to `.claude/skills/tutor-board/SKILL.md`'s learnings log.
