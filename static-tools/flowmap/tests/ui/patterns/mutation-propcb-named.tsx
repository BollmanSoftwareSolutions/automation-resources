import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function Child({ remove }: any) {
  return <button onClick={remove} />;
}
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-propcb-named') });
  const go = () => del.mutate();
  return <Child remove={go} />;
}
