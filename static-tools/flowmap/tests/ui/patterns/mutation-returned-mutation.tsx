import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useNav(): ReturnType<typeof useMutation<any, unknown, string>> {
  return useMutation<any, unknown, string>({ mutationFn: () => api.call('/api/mutation-returned-mutation') });
}
async function nav({ mutation }: any) {
  await mutation.mutateAsync('x');
}
export function Page() {
  const mutation = useNav();
  return <button onClick={() => nav({ mutation })} />;
}
