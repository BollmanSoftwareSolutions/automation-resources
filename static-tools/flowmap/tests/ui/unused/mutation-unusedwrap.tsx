import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps() {
  const neverStarted = useMutation({
    mutationFn: () => fetch('/api/unused-mutation-unusedwrap', { method: 'POST' }),
  });
  const zapNever = async () => {
    await neverStarted.mutateAsync();
  };
  return { zapNever };
}
export function Page() {
  useOps();
  return <div />;
}
