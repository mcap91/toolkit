---
name: startup
description: Session-start briefing for repos that use the kb toolkit (kb wiki records, kb dispatch, a chain.md critical path). Reads the critical path and the recent wiki git history, then reports what the last session landed, what of it remains open, and candidate next steps. Use at the start of a session, when the user says "/startup", "where are we", or "what was done last session", or to prime a fresh overseer. Also serves as a deliberate cheap first call when the operator wants to open a usage window.
---

# Startup

Produce a session-start briefing from the repo's own records: what the last session landed,
what of it remains open, and candidate next steps. Read only. This skill edits no records,
runs no tests, and dispatches nothing.

**Scope.** This skill is built for repos managed by the kb toolkit: it reads kb wiki records
(`wiki/issues/`, `wiki/sources/`, generated views), the kb dispatch state (`status`, handoff
responses), and `wiki/dashboard/chain.md` as the critical path. In a repo without kb, it
degrades to a plain git-history summary — possible, but not what it is for.

## Invocation

```
/startup
```

## Workflow

1. **Find the wiki repo.** The wiki may be its own nested git repository. Run
   `git -C wiki rev-parse --is-inside-work-tree` from the repo root; if it succeeds, wiki
   history lives in `git -C wiki log`, otherwise in the repo root's log.

2. **Establish "last session".** Take the wiki log's most recent calendar day with commits,
   plus everything since. Also check the repo root's log for the same span: code merges
   (`dispatch/HO-*` merges, host-gate commits) land there, record edits land in the wiki repo.
   When a dispatch `status` tool is available, call it: in-flight runs and a stale server are
   part of the picture. Report what it says; fix nothing.

3. **Read the critical path.** If `wiki/dashboard/chain.md` exists, read it and note the
   current stage and its gate. If it does not exist, say "no critical path" and move on.

4. **Collect what changed.** From the last-session commits, list the changed records
   (issues, sources, decisions, initiatives). For each changed work item, read its
   frontmatter `status` and, when present, its open Resolutions rows and owed Hardening
   checks. Commit messages name what merged; trust the records for current state. Also run
   the wiki repo's `git status --short`: a dirty record file means a parallel session may be
   mid-edit, and the briefing may go stale within minutes — say so if one is dirty.

5. **Classify.**
   - **Landed:** merged slices, closed work items, rulings recorded, captures appended.
   - **Remains:** open items the last session touched, each with the one thing that blocks
     it (an unruled Resolutions row, an owed check, a refusal to clear, a dependency).
   - **Candidates:** next steps the records themselves already name — dispatchable slices,
     ruled-but-unbuilt items, owed re-checks. Candidates are suggestions, never new scope.

6. **Report.** Lead with one line on the critical path's state, then three short sections:
   done last session, remains (with blockers), candidate next steps. Keep it under about
   300 words. Stamp the briefing with the wiki commit it was read against, so a reader can
   tell a stale read from a wrong one. End with the single most useful next action and,
   when a decision is open, the one question whose answer unblocks the most work — restate
   that question in plain words; never quote a record row's text verbatim, since row text
   can carry shorthand (old run names, host labels) a fresh reader cannot place.

## Notes

- This is also the overseer's priming read: a fresh overseer runs it before anything else.
- Report mismatches (a record says done, the code or log disagrees) instead of resolving
  them silently.
