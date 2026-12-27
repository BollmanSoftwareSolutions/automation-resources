import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({
    mutationFn: () => api.call('/api/mutation-child-onprop-wrapped'),
  });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
function Main({ onRemove }: any) {
  const go = async () => {
    await onRemove(1);
  };
  return <button onClick={go} />;
}
export function Page() {
  const { remove } = useOps();
  return <Main onRemove={remove} />;
}
