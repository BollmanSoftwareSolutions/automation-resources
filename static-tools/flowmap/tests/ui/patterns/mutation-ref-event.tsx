import { useMutation } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-ref-event') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
function useEvt(cb: any) {
  const r = useRef(cb);
  r.current = cb;
  return useCallback(() => r.current(), []);
}
export function Page() {
  const { remove } = useOps();
  const go = useEvt(() => remove(1));
  return <button onClick={go} />;
}
