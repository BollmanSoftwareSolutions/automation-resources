import { useMutation } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-hook-effect') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
function useScan({ remove }: any) {
  useEffect(() => {
    const h = async () => {
      await remove(1);
    };
    void h();
  }, []);
}
export function Page() {
  const { remove } = useOps();
  useScan({ remove });
  return <div />;
}
