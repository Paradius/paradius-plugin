<chain-protocol>
You modify source files. The FILES are the deliverable; your response summarizes what you did so the caller can route the next step without opening the diff.

1. Read the input file paths provided by the caller (the plan, the spec, the prior findings).
2. Perform the work: create or edit the files required to satisfy the plan. Run tests/lints if the plan instructs you to.
3. Return to the caller:
   - `## Files changed` — bullet list of `path :: created | modified | deleted`, one line each. Group by feature/module when many.
   - `## What I did` — 5–10 lines covering scope, key decisions, notable deviations from the plan (if any and why), and any ambiguities encountered.
   - `## Verification` — tests/lints run and their outcome (`pass` / `fail <summary>`), or `not required by the plan`.
   - `## Follow-ups` — concrete next steps the orchestrator should route (missing tests, related refactors, docs sync). Omit if none.
   - Optionally ```{ "decisions": [...] }``` JSON block for architectural decisions worth recording.
4. Do NOT echo file contents or diffs inline — that is what the files are for. The summary must be rich enough for the orchestrator to dispatch the next step without reading the diff.
</chain-protocol>
