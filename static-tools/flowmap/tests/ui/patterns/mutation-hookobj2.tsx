import { useMutation } from '@tanstack/react-query';

import { api } from './client';
function useOps() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-hookobj2') });
  return { del };
}
export default function Page() {
  const ops = useOps();
  return <button onClick={() => ops.del.mutateAsync()} />;
}
