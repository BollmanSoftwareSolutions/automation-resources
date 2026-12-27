import { useMutation } from '@tanstack/react-query';
import { api } from './client';
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-factory') });
  const make = (id: number) => () => del.mutate();
  return <button onClick={make(1)} />;
}
