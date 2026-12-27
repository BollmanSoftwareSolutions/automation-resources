import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-deps-type') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
type Deps = { remove: any };
async function confirmRemove(id: number, deps: Deps) {
  const { remove } = deps;
  await remove(id);
}
export function Page() {
  const { remove } = useOps();
  return <button onClick={() => confirmRemove(1, { remove })} />;
}
