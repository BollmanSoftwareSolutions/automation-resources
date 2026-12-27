import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(x?: any) {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-early-return') });
  if (!x) return { del: null };
  return { del };
}
export function Page() {
  const o = useOps(1);
  return <button onClick={() => o.del!.mutate()} />;
}
