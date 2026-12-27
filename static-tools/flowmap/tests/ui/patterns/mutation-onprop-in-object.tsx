import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-onprop-in-object') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
function Main({ actions }: any) {
  return <button onClick={() => actions.onRemove(1)} />;
}
export function Page() {
  const { remove } = useOps();
  return <Main actions={{ onRemove: remove }} />;
}
