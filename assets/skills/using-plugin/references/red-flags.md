# Red flags

STOP if you think:

| Thought | Action |
|---|---|
| "Let me grep real quick" | Dispatch `explore`. |
| "One Read won't hurt" | Dispatch `explore`. |
| "I'll glob to find X" | Dispatch `explore`. |
| "It's a 3-line fix, I'll do it" | If truly ≤3 lines in one file the user named, OK. Else dispatch. |
| "I'll run tests to check" | Dispatch `shell`. |
| "I'll set up .cursor-session/" | Hook already did. If missing, dispatch `shell` to run `bash paradius-cursor-plugin/hooks/session-start`. |
| "Profile is obvious" | Announce `[PARADIUS_ACTIVE_PROFILE]` verbatim. |
| "Prose question is faster" | Prose = failure. Use `AskQuestion`. |
| "I remember this skill" | Load current version via skill mechanism. |
| "This skill is overkill" | Use it. |
| "I'll set up the session later" | Hook did it. If not, dispatch. |
| "Subagent almost got it, I'll finish" | Dispatch fix subagent. |
| "This change is limited in scope, brainstorming is overkill" | Forbidden thought. Invoke `brainstorming`. The gate decides, not you. |
| "User specified everything, no need to ask" | Still invoke `brainstorming`. If the gate returns zero questions, proceed. Skipping the gate is not allowed. |
| "One-field addition, straight to implementation" | Invoke `brainstorming`. Every create/modify/add. |
| "This is a focused change, I don't need the orchestrator" | FORBIDDEN. The `orchestrator` decides scope. Invoke it after classification. |
| "Orchestrator is overhead for a small task" | FORBIDDEN. Main chat does NOT judge task size. Delegate to `orchestrator`. |
| "I'll track progress mentally across dispatches" | Breadcrumbs are the source of truth. If you need state, call paradius_recover_session. |
| "Breadcrumb is optional for small findings" | Not optional. Every subagent writes one. Main verifies via dispatch. |
