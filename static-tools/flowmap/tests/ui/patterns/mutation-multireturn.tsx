import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(x: any) {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-multireturn') });
  if (x) {
    return { remove: del.mutate };
  }
  return { remove: del.mutateAsync };
}
export function Page() {
  const o = useOps(1);
  return <button onClick={() => o.remove()} />;
}
