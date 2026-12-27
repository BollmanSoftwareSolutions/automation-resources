import { useMutation } from '@tanstack/react-query';
import { useEffect } from 'react';
import { scanner } from './svc';
function useNav() {
  return useMutation({ mutationFn: () => fetch('/api/service', { method: 'POST' }) });
}
export function useReader(): void {
  const nav = useNav();
  useEffect(() => {
    const onScan = (q: string): void => {
      if (!q) {
        return;
      }
      nav.mutate(undefined);
    };
    return scanner.subscribe(onScan);
  }, []);
}
export function Page() {
  useReader();
  return <div />;
}
