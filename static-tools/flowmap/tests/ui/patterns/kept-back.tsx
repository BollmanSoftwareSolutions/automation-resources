import { useMutation } from '@tanstack/react-query';
import { useCallback, useRef } from 'react';
import { useTopBar } from './header';
export function Page() {
  const m = useMutation({ mutationFn: () => fetch('/api/back', { method: 'POST' }) });
  const r = useRef(m);
  r.current = m;
  const goBack = useCallback(async () => {
    try {
      await r.current.mutateAsync();
    } catch {}
  }, []);
  useTopBar({ title: 'x', onBack: goBack });
  return <div />;
}
