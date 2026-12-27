import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({
    mutationFn: () => api.call('/api/mutation-helper-destr-handler'),
  });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
async function doRemove({ remove }: any) {
  await remove(1);
}
export function Page() {
  const { remove } = useOps();
  const go = async () => {
    await doRemove({ remove });
  };
  return <button onClick={go} />;
}
