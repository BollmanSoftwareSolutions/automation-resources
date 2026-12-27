import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-objectofmuts') });
  return { mutations: { del } };
}
export function Page() {
  const { mutations } = useOps();
  return <button onClick={() => mutations.del.mutate()} />;
}
