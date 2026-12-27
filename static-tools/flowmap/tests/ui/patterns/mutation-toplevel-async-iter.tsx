import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({
    mutationFn: () => api.call('/api/mutation-toplevel-async-iter'),
  });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
export function Page() {
  const { remove } = useOps();
  const go = async (ids: any[]) => {
    for (const i of ids) {
      await remove(i);
    }
    await Promise.all(ids.map((i) => remove(i)));
  };
  return <button onClick={() => go([1])} />;
}
