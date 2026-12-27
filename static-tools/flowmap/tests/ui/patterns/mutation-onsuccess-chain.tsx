import { useMutation } from '@tanstack/react-query';
import { api } from './client';
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-onsuccess-chain') });
  const add = useMutation({
    mutationFn: async () => 1,
    onSuccess: () => {
      del.mutate();
    },
  });
  return <button onClick={() => add.mutate()} />;
}
