import { agentOnlineUntil } from '../../src/utils/agentLiveness';

const TIMEOUT = 90_000;
const HEARTBEAT = 1_000_000;
const LATER = HEARTBEAT + 36 * 60_000;

describe('agentOnlineUntil', () => {
	it('is the last heartbeat plus the timeout without any command', () => {
		expect(agentOnlineUntil(HEARTBEAT, [], TIMEOUT)).toBe(HEARTBEAT + TIMEOUT);
		expect(agentOnlineUntil(null, [], TIMEOUT)).toBeNull();
	});

	it.each(['leased', 'acknowledged', 'running', 'cancelled'])(
		'keeps the Agent online until the lease of a %s command ends',
		state => {
			// A cancelled command carries the server's completion time; it is not used.
			const command = { state, leaseExpiresAt: LATER, completedAt: LATER - 1 };
			expect(agentOnlineUntil(HEARTBEAT, [command], TIMEOUT)).toBe(LATER);
			expect(agentOnlineUntil(null, [command], TIMEOUT)).toBe(LATER);
		}
	);

	it.each(['completed', 'failed'])('counts a %s command like a heartbeat', state => {
		const command = { state, leaseExpiresAt: LATER + 600_000, completedAt: LATER };
		expect(agentOnlineUntil(HEARTBEAT, [command], TIMEOUT)).toBe(LATER + TIMEOUT);
	});

	it('never counts an outcome beyond the lease it was reported under', () => {
		const command = { state: 'failed', leaseExpiresAt: LATER, completedAt: LATER + 3_600_000 };
		expect(agentOnlineUntil(HEARTBEAT, [command], TIMEOUT)).toBe(LATER + TIMEOUT);
	});

	it.each([
		{ state: 'queued', leaseExpiresAt: null, completedAt: null },
		{ state: 'cancelled', leaseExpiresAt: null, completedAt: LATER },
		{ state: 'expired', leaseExpiresAt: LATER, completedAt: LATER },
		{ state: 'completed', leaseExpiresAt: LATER, completedAt: null },
	])('ignores a command that shows no contact: %o', command => {
		expect(agentOnlineUntil(HEARTBEAT, [command], TIMEOUT)).toBe(HEARTBEAT + TIMEOUT);
		expect(agentOnlineUntil(null, [command], TIMEOUT)).toBeNull();
	});

	it('uses the latest evidence, so an old command never shortens a fresh heartbeat', () => {
		const old = { state: 'completed', leaseExpiresAt: HEARTBEAT, completedAt: HEARTBEAT - 60_000 };
		const recent = { state: 'completed', leaseExpiresAt: LATER + 1, completedAt: LATER };
		expect(agentOnlineUntil(HEARTBEAT, [old], TIMEOUT)).toBe(HEARTBEAT + TIMEOUT);
		expect(agentOnlineUntil(HEARTBEAT, [recent, old], TIMEOUT)).toBe(LATER + TIMEOUT);
	});
});
