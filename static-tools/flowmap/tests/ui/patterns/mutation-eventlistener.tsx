import { useMutation } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from './client';
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-eventlistener') });
  useEffect(() => {
    const h = () => del.mutate();
    window.addEventListener('scan', h);
  }, []);
  return <div />;
}
