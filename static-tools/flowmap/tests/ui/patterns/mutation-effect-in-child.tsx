import { useMutation } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-effect-in-child') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
function Main({ remove }: any) {
  useEffect(() => {
    void remove(1);
  }, [remove]);
  return <div />;
}
export function Page() {
  const { remove } = useOps();
  return <Main remove={remove} />;
}
