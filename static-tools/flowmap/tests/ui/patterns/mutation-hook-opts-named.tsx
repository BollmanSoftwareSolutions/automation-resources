import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-hook-opts-named') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
function useActions({ remove }: any) {
  async function go() {
    await remove(1);
  }
  return { go };
}
export function Page() {
  const { remove } = useOps();
  const actions = useActions({ remove });
  return <button onClick={() => void actions.go()} />;
}
