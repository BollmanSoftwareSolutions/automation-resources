import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-child-helper') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
async function doRemove({ remove }: any) {
  await remove(1);
}
function Main({ remove }: any) {
  return <button onClick={() => doRemove({ remove })} />;
}
export function Page() {
  const { remove } = useOps();
  return <Main remove={remove} />;
}
