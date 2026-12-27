import { useMutation } from '@tanstack/react-query';
function useCodes() {
  const searchMutation = useMutation({ mutationFn: () => fetch('/api/unused-hook-3', { method: 'POST' }) });
  const apply = useMutation({ mutationFn: () => fetch('/api/used3', { method: 'POST' }) });
  return { searchCodes: () => searchMutation.mutate(), searchMutation, apply };
}
export function Page() {
  const { apply: go } = useCodes();
  return <button onClick={() => go.mutate()} />;
}
