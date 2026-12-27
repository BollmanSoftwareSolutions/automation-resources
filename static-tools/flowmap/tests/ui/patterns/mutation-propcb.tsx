import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function Child({ remove }: any) {
  return <button onClick={() => remove()} />;
}
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-propcb') });
  return <Child remove={() => del.mutate()} />;
}
