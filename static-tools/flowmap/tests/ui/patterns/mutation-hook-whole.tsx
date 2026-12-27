import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-hook-whole') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
function useActions({ ops }: any) {
  const go = async () => {
    await ops.remove(1);
  };
  return { go };
}
export function Page() {
  const ops = useOps();
  const { go } = useActions({ ops });
  return <button onClick={() => go()} />;
}
