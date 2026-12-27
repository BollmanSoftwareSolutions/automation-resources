import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';
import { api } from './client';
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-refassign') });
  const r = useRef<any>(null);
  r.current = del.mutateAsync;
  return (
    <button
      onClick={async () => {
        await r.current();
      }}
    />
  );
}
