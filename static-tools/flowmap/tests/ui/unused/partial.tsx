import { useMutation } from '@tanstack/react-query';
function useThings() {
  const details = useMutation({ mutationFn: () => fetch('/api/unused-hook-1', { method: 'POST' }) });
  const zip = useMutation({ mutationFn: () => fetch('/api/used1', { method: 'POST' }) });
  return { getDetails: details.mutateAsync, zip, isLoading: details.isPending || zip.isPending };
}
export function Page() {
  const { zip, isLoading } = useThings();
  return <button onClick={() => zip.mutate()} />;
}
