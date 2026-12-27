import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-inline-opt') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
async function run({ action }: any) {
  await action();
}
export function Page() {
  const { remove } = useOps();
  return <button onClick={() => run({ action: () => remove(1) })} />;
}
