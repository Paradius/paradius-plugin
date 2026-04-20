/**
 * Defense-in-depth: nested dispatches must not target an Opus model id (Main session only).
 */
export function nestedOpusDenyForModelId(modelId: string): string | null {
  if (/opus/i.test(modelId)) {
    return "NO-Opus-nested: solo Main (Gabriel) puede ser Opus. Nested dispatch debe usar SONNET o COMPOSER.";
  }
  return null;
}
