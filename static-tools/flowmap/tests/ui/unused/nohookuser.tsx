import { useMutation } from '@tanstack/react-query';
export function useStoreList() {
  const mutation = useMutation({ mutationFn: () => fetch('/api/unused-hook-2', { method: 'POST' }) });
  return { list: mutation.mutateAsync, isLoading: mutation.isPending };
}
