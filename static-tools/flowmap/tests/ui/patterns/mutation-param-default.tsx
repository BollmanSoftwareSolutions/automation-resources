import { useMutation } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-param-default') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
function useA({ remove }: any = {}) {
  const go = async () => {
    try {
      await remove(1);
    } finally {
    }
  };
  return useMemo(() => ({ go }), []);
}
export function Page() {
  const { remove } = useOps();
  const a = useA({ remove });
  return <button onClick={() => a.go()} />;
}
