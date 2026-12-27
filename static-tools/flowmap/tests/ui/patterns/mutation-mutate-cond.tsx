import { useMutation } from '@tanstack/react-query';
import { api } from './client';
export function Page({ on }: any) {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-mutate-cond') });
  const add = useMutation({ mutationFn: async () => 1 });
  const m = on ? add : del;
  return <button onClick={() => m.mutate()} />;
}
