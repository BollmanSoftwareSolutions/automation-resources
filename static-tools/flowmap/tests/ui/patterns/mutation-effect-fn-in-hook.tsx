import { useMutation } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from './client';
function useOps() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-effect-fn-in-hook') });
  const { mutate } = del;
  useEffect(() => {
    mutate();
  }, [mutate]);
}
export function Page() {
  useOps();
  return <div />;
}
