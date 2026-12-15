import { notificationFixture } from '../fixtures/notifications';
import { notificationText } from '../../src/notifications/terminalPayload';
import { problemFromErrorText } from '../../src/notifications/problemExplanations';
import {
	scheduledDispatchFailure,
	type ScheduledDispatchCode,
} from '../../src/utils/remoteBackupDiagnostics';

/** docs/SCHEDULED_AGENT_OFFLINE.md: a refused scheduled run reaches the durable outbox. */
describe('backup.failed for a scheduled run the server refused', () => {
	let fixture: ReturnType<typeof notificationFixture>;
	beforeEach(() => {
		fixture = notificationFixture();
		const channel = fixture.store.saveChannel(fixture.channel('smtp'));
		fixture.store.saveSubscription('plan-01', {
			enabled: true,
			channelIds: [channel.id],
			events: ['backup.failed'],
		});
	});
	afterEach(() => fixture.sqlite.close());

	function refused(id: string, code: ScheduledDispatchCode, reason?: string) {
		const now = Math.floor(fixture.now() / 1000);
		fixture.sqlite
			.prepare(
				'INSERT INTO backups(id,plan_id,status,in_progress,success,started_at,ended_at,created_at,error_msg,progress_stats) VALUES (?,?,?,?,?,?,?,?,?,?)'
			)
			.run(
				id,
				'plan-01',
				'failed',
				0,
				0,
				now,
				now,
				now,
				scheduledDispatchFailure(code, reason),
				JSON.stringify({
					bytesProcessed: 0,
					filesProcessed: 0,
					total_files_processed: 0,
					total_bytes_processed: 0,
					sourceFailure: { failureStage: 'scheduled-dispatch', failureCode: code },
					missedScheduledRuns: 1,
				})
			);
	}

	it('sends one message that names the offline Agent, also when later missed runs are counted', () => {
		refused('backup-refused-01', 'agent-offline');
		fixture.store.reconcile();
		const deliveries = fixture.store.deliveries();
		expect(deliveries).toEqual([expect.objectContaining({ eventType: 'backup.failed' })]);
		const payload = fixture.store.payload(deliveries[0].eventId);
		expect(payload.error).toEqual({ category: 'agent-offline' });
		const { subject, text } = notificationText(payload);
		expect(subject).toContain('Example Application');
		expect(text).toContain('The Agent was offline at the scheduled time');
		expect(text).toContain('systemctl status pluton-agent.service');

		// The next refused tick of the same outage updates this row: no second message.
		fixture.sqlite
			.prepare('UPDATE backups SET ended_at=ended_at+3600,progress_stats=? WHERE id=?')
			.run(JSON.stringify({ missedScheduledRuns: 2 }), 'backup-refused-01');
		fixture.store.reconcile();
		expect(fixture.store.deliveries()).toHaveLength(1);
	});

	it('names a revoked Agent and any other refusal with their own category', () => {
		refused('backup-refused-02', 'agent-unavailable');
		refused('backup-refused-03', 'scheduled-run-refused', 'Remote agent identity changed.');
		fixture.store.reconcile();
		const categories = fixture.store
			.deliveries()
			.map(delivery => fixture.store.payload(delivery.eventId).error?.category)
			.sort();
		expect(categories).toEqual(['agent-unavailable', 'scheduled-run-refused']);
	});

	it('explains the recorded text in the legacy plan email too', () => {
		expect(problemFromErrorText(scheduledDispatchFailure('agent-offline'))?.title).toBe(
			'The Agent was offline at the scheduled time'
		);
		expect(
			problemFromErrorText(scheduledDispatchFailure('scheduled-run-refused', 'Plan not ready (v1).'))
				?.title
		).toBe('The scheduled backup was refused before it started');
	});
});
