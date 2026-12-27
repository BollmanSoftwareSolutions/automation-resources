import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps() {
  const zapMut = useMutation({
    mutationFn: () => fetch('/api/unused-mutation-unusedpending', { method: 'POST' }),
  });
  return { busy: zapMut.isPending };
}
export function Page() {
  const { busy } = useOps();
  return <div>{busy}</div>;
}
