import { useMutation } from '@tanstack/react-query';

import { api } from './client';
function useOps() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-hookobj') });
  return { del, other: 1 };
}
export default function Page() {
  const { del } = useOps();
  return <button onClick={() => del.mutate()} />;
}
