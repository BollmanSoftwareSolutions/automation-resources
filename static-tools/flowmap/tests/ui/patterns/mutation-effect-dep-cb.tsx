import { useMutation } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { api } from './client';
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-effect-dep-cb') });
  const go = useCallback(async () => {
    await del.mutateAsync();
  }, [del]);
  useEffect(() => {
    void go();
  }, [go]);
  return <div />;
}
