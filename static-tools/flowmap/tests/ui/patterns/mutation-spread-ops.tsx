import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-spread-ops') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
function Main(props: any) {
  const { remove } = props;
  return <button onClick={() => remove(1)} />;
}
export function Page() {
  const ops = useOps();
  return <Main {...ops} />;
}
