import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderEmptyState } from "../../dist/dashboard/empty-state.mjs";

describe("renderEmptyState", () => {
  it("emits the contract markup and escapes message text", () => {
    const html = renderEmptyState(
      "panel-roles",
      "No dispatches <recorded> yet &mdash; run a session to see role usage.",
    );
    assert.match(html, /^<div class="empty-state" role="status" aria-live="polite">/);
    assert.ok(html.includes("No dispatches &lt;recorded&gt;"));
  });

  it("covers the three empty-state copy variants", () => {
    const roles = renderEmptyState(
      "panel-roles",
      "No dispatches recorded yet — run a session to see role usage.",
    );
    const truncs = renderEmptyState(
      "panel-truncations",
      "No truncations in this window — budget respected.",
    );
    const tickets = renderEmptyState(
      "panel-ticket-costs",
      "No tickets in this window. Cost tracking begins once a session completes.",
    );
    assert.ok(roles.includes("empty-state__message"));
    assert.ok(truncs.includes("truncations in this window"));
    assert.ok(tickets.includes("Cost tracking begins"));
  });
});
