import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function Child(p: any) {
  return <button onClick={() => p.ops.del.mutate()} />;
}
function useOps() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-spreadprops') });
  return { del };
}
export function Page() {
  const ops = useOps();
  const props = { ops };
  return <Child {...props} />;
}
