/**
 * Cheap token estimate for MCP result capping (`chars / 4`, rounded up).
 *
 * WARNING: `chars/4` systematically undercounts tokens for dense content
 * (JSON, CJK, emoji) by roughly 30–60%. A result that clears this cap at
 * "2000 tokens" may actually be materially larger in Claude's tokenizer. The
 * cap is therefore a soft upper bound; for precise accounting consider a real
 * tokenizer dependency if/when one is available for this package graph.
 *
 * The cap exists for economy, not security (see defender §3.2 / plan A).
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
