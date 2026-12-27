import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useFlow(fn: any) {
  const go = async () => {
    await fn();
  };
  return { go };
}
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-hook-calls-param') });
  const { go } = useFlow(del.mutateAsync);
  return <button onClick={go} />;
}
