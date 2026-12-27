import { useMutation } from '@tanstack/react-query';

import { api } from './client';
import { useCallback } from 'react';
function useOps() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-usecallback') });
  const go = useCallback(async () => {
    await del.mutateAsync();
  }, [del]);
  return { go };
}
export default function Page() {
  const { go } = useOps();
  return <button onClick={go} />;
}
