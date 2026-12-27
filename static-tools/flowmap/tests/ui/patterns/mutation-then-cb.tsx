import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-then-cb') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
export function Page() {
  const { remove } = useOps();
  const go = () => {
    remove(1).then(() => {});
  };
  return <button onClick={go} />;
}
