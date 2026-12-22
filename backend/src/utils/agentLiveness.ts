/** What one durable command shows about its Agent. Times are epoch milliseconds. */
export type AgentCommandContact = {
	state: string;
	leaseExpiresAt: number | null;
	completedAt: number | null;
};

/**
 * The moment an Agent stops counting as online, or null when nothing shows it was ever there.
 *
 * An Agent sends no heartbeat while it executes a command, so after a long backup its last
 * heartbeat is as old as the backup. Its command is the evidence for that time:
 * - a lease it holds keeps it online until the lease ends, also while it stops a cancelled command;
 * - the outcome it reports counts like a heartbeat, which covers the seconds until its next one.
 *
 * Only the Agent's own requests write `completed` and `failed`. The server writes `cancelled` and
 * `expired`, so their completion time shows nothing about the Agent.
 */
export function agentOnlineUntil(
	lastSeen: number | null,
	commands: readonly AgentCommandContact[],
	timeoutMs: number
): number | null {
	let until = lastSeen === null ? null : lastSeen + timeoutMs;
	for (const { state, leaseExpiresAt, completedAt } of commands) {
		if (leaseExpiresAt === null) continue; // Never leased: the Agent has not seen it.
		let shown: number;
		if (['leased', 'acknowledged', 'running', 'cancelled'].includes(state)) shown = leaseExpiresAt;
		else if (['completed', 'failed'].includes(state) && completedAt !== null)
			shown = Math.min(completedAt, leaseExpiresAt) + timeoutMs;
		else continue;
		if (until === null || shown > until) until = shown;
	}
	return until;
}
