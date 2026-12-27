import { useMutation } from '@tanstack/react-query';
import { useCallback } from 'react';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-retry-cb') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
async function inner({ remove }: any) {
  await remove(1);
}
function useA({ remove }: any) {
  const go = useCallback(async () => {
    await inner({ remove });
  }, [remove]);
  return { go };
}
export function Page() {
  const { remove } = useOps();
  const { go } = useA({ remove });
  return (
    <button
      onClick={() => {
        void go();
      }}
    />
  );
}
