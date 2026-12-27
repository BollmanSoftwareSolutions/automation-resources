import { useMutation } from '@tanstack/react-query';

import { api } from './client';
function Child({ ops }: { ops: ReturnType<typeof useOps> }) {
  return <button onClick={() => ops.del.mutate()} />;
}
function useOps() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-nestedprop') });
  return { del };
}
export default function Page() {
  const ops = useOps();
  return <Child ops={ops} />;
}
