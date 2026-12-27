import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { api } from './client';
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-refmutation') });
  const r = useRef(del);
  r.current = del;
  useEffect(() => {
    r.current.mutate();
  }, []);
  return <div />;
}
