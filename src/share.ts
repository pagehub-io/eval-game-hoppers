// Shareable-score URL construction. Kept separate so it can be unit-tested
// without a DOM.

/**
 * Build the copy-paste-shareable URL for a finished run.
 * Shape: <origin>/?score=<N>&seed=<S>
 */
export function buildShareUrl(origin: string, score: number, seed: string): string {
  const base = origin.replace(/\/+$/, "");
  const params = new URLSearchParams({ score: String(score), seed });
  return `${base}/?${params.toString()}`;
}

/** Human-readable banner text shown when a shared URL is opened. */
export function sharedBannerText(score: number, seed: string): string {
  return `You scored ${score} on seed ${seed}`;
}
