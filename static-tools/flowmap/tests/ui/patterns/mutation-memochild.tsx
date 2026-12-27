import { useMutation } from '@tanstack/react-query';
import { memo } from 'react';
import { api } from './client';
const Child = memo(function Child({ ops }: any) {
  return <button onClick={() => ops.remove(1)} />;
});
function useOps() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-memochild') });
  const remove = async (x: any) => {
    await del.mutateAsync(x);
  };
  return { remove };
}
export function Page() {
  const ops = useOps();
  return <Child ops={ops} />;
}
