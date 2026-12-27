import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useInner() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-nested-hook-obj') });
  const run = async () => {
    await del.mutateAsync();
  };
  return { run };
}
function useOps() {
  const inner = useInner();
  return { ...inner, x: 1 };
}
export function Page() {
  const { run } = useOps();
  return <button onClick={() => void run()} />;
}
