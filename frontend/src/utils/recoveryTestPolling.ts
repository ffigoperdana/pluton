/**
 * Whether a recovery test is queued or running, the only time the plan page
 * needs to poll recovery tests quickly. Polling every 5 s on every open plan
 * page, with nothing running, used a large share of the server's per-address
 * API budget.
 */
export function recoveryTestActive(tests: readonly { status?: string }[] | undefined): boolean {
   return !!tests?.some((test) => test.status === 'queued' || test.status === 'running');
}
