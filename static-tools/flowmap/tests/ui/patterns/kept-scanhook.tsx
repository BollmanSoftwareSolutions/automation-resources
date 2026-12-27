import { useMutation } from '@tanstack/react-query';
import { useEffect } from 'react';
import { scanner } from './svc';
function useScan({ onQuery }: any) {
  useEffect(() => scanner.subscribe(onQuery), []);
}
export function Page() {
  const m = useMutation({ mutationFn: () => fetch('/api/scanhook', { method: 'POST' }) });
  const look = m.mutateAsync;
  const run = async (q: string) => {
    const t = await look();
  };
  useScan({ onQuery: run, ok: true });
  return <div />;
}
