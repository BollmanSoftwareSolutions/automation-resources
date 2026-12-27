import { useMutation } from '@tanstack/react-query';
import { api } from './client';
async function guard(fn: any) {
  await fn();
}
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-passfn') });
  const go = async () => {
    await del.mutateAsync();
  };
  return <button onClick={() => guard(go)} />;
}
