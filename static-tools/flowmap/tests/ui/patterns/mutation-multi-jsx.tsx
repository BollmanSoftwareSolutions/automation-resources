import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function Child({ m }: any) {
  return <button onClick={() => m.mutate()} />;
}
export function A() {
  const other = useMutation({ mutationFn: () => fetch('/api/mutation-multi-jsx-other') });
  return <Child m={other} />;
}
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-multi-jsx') });
  return <Child m={del} />;
}
