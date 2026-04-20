/**
 * Defense-in-depth: nested dispatches must not target an Opus model id (Main session only).
 */
export function nestedOpusDenyForModelId(modelId: string): string | null {
  if (/opus/i.test(modelId)) {
    return "NO_OPUS_NESTED: Opus is reserved for the Main session. Nested dispatches must use SONNET or COMPOSER.";
  }
  return null;
}
