import { useMutation } from '@tanstack/react-query';
import { api } from './client';
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-in-mutationfn') });
  const add = useMutation({
    mutationFn: async () => {
      await del.mutateAsync();
    },
  });
  return <button onClick={() => add.mutate()} />;
}
