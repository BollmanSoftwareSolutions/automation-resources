import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';
import { api } from './client';
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-ref') });
  const r = useRef(del.mutate);
  return <button onClick={() => r.current()} />;
}
