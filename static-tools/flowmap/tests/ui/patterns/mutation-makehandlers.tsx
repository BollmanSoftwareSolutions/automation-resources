import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-makehandlers') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
function makeHandlers({ remove }: any) {
  return {
    go: async () => {
      await remove(1);
    },
  };
}
export function Page() {
  const { remove } = useOps();
  const h = makeHandlers({ remove });
  return <button onClick={() => h.go()} />;
}
