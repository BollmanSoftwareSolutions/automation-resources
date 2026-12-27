import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-child-props') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
function Main({ remove, title }: any) {
  return <button onClick={() => remove(1)} />;
}
export function Page() {
  const { remove } = useOps();
  return <Main remove={remove} title="x" />;
}
