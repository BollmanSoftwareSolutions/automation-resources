import { useMutation } from '@tanstack/react-query';
import { api } from './client';
async function doIt(m: any) {
  await m.mutateAsync();
}
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-mutation-param') });
  return <button onClick={() => doIt(del)} />;
}
