import { Router, type Request, type Response } from 'express';
import authM from '../middlewares/authMiddleware';
import { AppError } from '../utils/AppError';
import type { ServerActivityService } from '../services/ServerActivityService';

/** Long reads this server runs on repositories (docs/BACKUP_PRIORITY.md). */
export function createActivityRouter(
	service: Pick<ServerActivityService, 'list' | 'act' | 'replicationQueue' | 'runningBackups'>,
	router: Router = Router()
): Router {
	const failure = (res: Response, error: unknown, fallback: string) =>
		res.status(error instanceof AppError ? error.statusCode : 500).json({
			success: false,
			error: error instanceof AppError ? error.message : fallback,
		});
	router.use(authM, (_req, res, next) => {
		res.setHeader('Cache-Control', 'private, no-store');
		next();
	});
	router.get('/', async (_req: Request, res: Response) => {
		try {
			// The replication queue (docs/ACTIVITY_REPLICATION_QUEUE.md) and the backups in progress
			// (docs/ACTIVITY_RUNNING_BACKUPS.md) are separate: when one cannot be read, the rest
			// still shows and that part is null.
			const [items, replication, backups] = await Promise.all([
				service.list(),
				service.replicationQueue().catch(() => null),
				service.runningBackups().catch(() => null),
			]);
			res.status(200).json({ success: true, result: { items, replication, backups } });
		} catch (error) {
			failure(res, error, 'Server activity is unavailable.');
		}
	});
	for (const action of ['stop', 'run-now'] as const)
		router.post(`/:id/${action}`, async (req: Request, res: Response) => {
			try {
				if (Object.keys(req.query).length) throw new AppError(400, 'Select one activity.');
				res.status(200).json({ success: true, result: await service.act(req.params.id, action) });
			} catch (error) {
				failure(res, error, 'The activity could not be changed.');
			}
		});
	return router;
}
