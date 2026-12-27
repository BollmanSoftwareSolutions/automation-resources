import { useMutation } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api } from './client';
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-memo-obj') });
  const ops = useMemo(() => ({ remove: () => del.mutate() }), [del]);
  return <button onClick={ops.remove} />;
}
