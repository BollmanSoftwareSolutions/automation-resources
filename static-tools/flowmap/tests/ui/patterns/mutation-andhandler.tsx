import { useMutation } from '@tanstack/react-query';
import { api } from './client';
export function Page({ on }: any) {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-andhandler') });
  return <button onClick={on && (() => del.mutate())} />;
}
