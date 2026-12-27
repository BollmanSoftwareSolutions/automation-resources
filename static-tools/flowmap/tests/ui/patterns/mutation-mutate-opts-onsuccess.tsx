import { useMutation } from '@tanstack/react-query';
import { api } from './client';
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-mutate-opts-onsuccess') });
  const add = useMutation({ mutationFn: async () => 1 });
  return (
    <button
      onClick={() =>
        add.mutate(undefined, {
          onSuccess: () => {
            del.mutate();
          },
        })
      }
    />
  );
}
