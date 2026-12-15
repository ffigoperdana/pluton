import {
	remoteBackupFailure,
	scheduledDispatchFailure,
} from '../../src/utils/remoteBackupDiagnostics';
import { projectRemoteProgress } from '../../src/utils/remoteBackupProgress';

describe('scheduled dispatch failures (docs/SCHEDULED_AGENT_OFFLINE.md)', () => {
	it('names the closed code and stage, never a reason for an offline Agent', () => {
		expect(scheduledDispatchFailure('agent-offline')).toBe(
			'The Agent was offline at the scheduled time and did not come back within the offline timeout, so this scheduled backup did not run. Check the host, its network and the pluton-agent service; the next scheduled run tries again. (scheduled-dispatch/agent-offline).'
		);
		expect(remoteBackupFailure({ failureStage: 'scheduled-dispatch', failureCode: 'agent-offline' })).toBe(
			scheduledDispatchFailure('agent-offline')
		);
	});

	it('flattens and bounds a server reason and keeps the code parseable at the end', () => {
		const reason = `Line one\nline\u0007 two (detail).${'x'.repeat(400)}`;
		const text = scheduledDispatchFailure('scheduled-run-refused', reason);
		expect(text).not.toMatch(/[\n\u0007]/);
		expect(text).toContain('Reason: Line one line two (detail).');
		expect(text.length).toBeLessThan(500);
		expect(text).toMatch(/ \(scheduled-dispatch\/scheduled-run-refused\)\.$/);
	});

	it('projects a refused run with its closed message and failure code for the UI', () => {
		const at = new Date('2026-01-01T02:00:00Z');
		const failure = { failureStage: 'scheduled-dispatch', failureCode: 'agent-unavailable' };
		const projected = projectRemoteProgress({
			id: 'backup-refused-01',
			planId: 'plan-01',
			status: 'failed',
			success: false,
			inProgress: false,
			createdAt: at,
			started: at,
			ended: at,
			errorMsg: scheduledDispatchFailure('agent-unavailable'),
			progressStats: {
				bytesProcessed: 0,
				filesProcessed: 0,
				total_files_processed: 0,
				total_bytes_processed: 0,
				sourceFailure: failure,
				missedScheduledRuns: 1,
			},
		} as any);
		expect(projected).toMatchObject({
			sourceFailure: failure,
			status: 'failed',
			events: [expect.objectContaining({ error: scheduledDispatchFailure('agent-unavailable') })],
		});
	});
});
