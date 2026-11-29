import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { API_URL } from '../utils/constants';
import { snapshotRequest, type ComparisonStatus } from '../utils/snapshotReview';
export function useSnapshotComparison(backupId: string, enabled: boolean) {
   const client = useQueryClient(),
      key = ['snapshot-comparison', backupId];
   const query = useQuery({
      queryKey: key,
      queryFn: ({ signal }) => snapshotRequest<ComparisonStatus>(API_URL, backupId, 'comparison', signal),
      enabled,
      gcTime: 0,
      staleTime: 30_000,
      retry: false,
      refetchOnWindowFocus: false,
      refetchInterval: (state) => (state.state.status !== 'error' && state.state.data?.state === 'preparing' ? 2000 : false),
   });
   const action = useMutation({
      // `run-now` starts the comparison while a backup uses the storage server.
      mutationFn: (operation: 'start' | 'run-now' | 'cancel') =>
         snapshotRequest<ComparisonStatus>(
            API_URL,
            backupId,
            'comparison',
            undefined,
            operation === 'cancel' ? 'DELETE' : 'POST',
            operation === 'cancel' ? {} : operation === 'run-now' ? { retry: true, runNow: true } : { retry: true },
         ),
      retry: false,
      onSuccess: (value) => client.setQueryData(key, value),
   });
   return { query, action };
}
