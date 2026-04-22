/**
 * @param _panelId Reserved for a11y / layout hooks (e.g. data-panel).
 */
export function renderEmptyState(_panelId: string, message: string): string {
  return `<div class="empty-state" role="status" aria-live="polite"><p class="empty-state__message">${escapeForEmptyStateHtml(
    message,
  )}</p></div>`;
}

function escapeForEmptyStateHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
