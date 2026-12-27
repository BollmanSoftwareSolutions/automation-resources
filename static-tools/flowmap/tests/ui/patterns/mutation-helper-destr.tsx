import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-helper-destr') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
async function doRemove({ remove, id }: { remove: any; id: number }) {
  await remove(id);
}
export function Page() {
  const { remove } = useOps();
  return <button onClick={() => doRemove({ remove, id: 1 })} />;
}
