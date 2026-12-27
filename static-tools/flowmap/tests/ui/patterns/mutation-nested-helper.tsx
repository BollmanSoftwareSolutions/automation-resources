import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-nested-helper') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
async function inner({ remove }: any) {
  await remove(1);
}
async function outer({ remove, x }: any) {
  await inner({ remove });
}
export function Page() {
  const { remove } = useOps();
  return <button onClick={() => outer({ remove, x: 1 })} />;
}
