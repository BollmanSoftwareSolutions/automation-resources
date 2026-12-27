import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-inner-fn') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
function useA({ remove }: any) {
  const step = async () => {
    await remove(1);
  };
  const go = async () => {
    await step();
  };
  return { go };
}
export function Page() {
  const { remove } = useOps();
  const { go } = useA({ remove });
  return <button onClick={() => go()} />;
}
