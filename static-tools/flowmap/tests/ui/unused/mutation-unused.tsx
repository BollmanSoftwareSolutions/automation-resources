import { useMutation } from '@tanstack/react-query';
import { api } from './client';
export function useOps() {
  const neverStarted = useMutation({
    mutationFn: () => fetch('/api/unused-mutation-unused', { method: 'POST' }),
  });
  return { neverStarted, y: 1 };
}
export function Page() {
  const { y } = useOps();
  return <div />;
}
