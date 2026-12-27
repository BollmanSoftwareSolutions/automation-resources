import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function Child({ onRemove }: any) {
  return <button onClick={onRemove} />;
}
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-onprop-child') });
  return <Child onRemove={del.mutate} />;
}
