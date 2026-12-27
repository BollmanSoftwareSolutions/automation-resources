import { useMutation } from '@tanstack/react-query';

import { api } from './client';
function useOps() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-callback') });
  const go = async () => {
    await del.mutateAsync();
  };
  return { go };
}
export default function Page() {
  const ops = useOps();
  return <button onClick={() => ops.go()} />;
}
