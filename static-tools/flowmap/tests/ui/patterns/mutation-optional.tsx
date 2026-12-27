import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-optional') });
  return {
    remove: async (x: any) => {
      await del.mutateAsync(x);
    },
  };
}
export function Page() {
  const ops = useOps();
  return <button onClick={() => ops?.remove?.(1)} />;
}
