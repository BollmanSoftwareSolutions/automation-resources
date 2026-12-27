import { useMutation } from '@tanstack/react-query';

import { api } from './client';
import { useEffect } from 'react';
export default function Page() {
  const m = useMutation({ mutationFn: () => api.call('/api/mutation-effect') });
  useEffect(() => {
    m.mutate();
  }, []);
  return <div />;
}
