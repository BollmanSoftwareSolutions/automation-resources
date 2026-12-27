import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function List({ render }: any) {
  return render(1);
}
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-renderprop') });
  return <List render={(x: any) => <button onClick={() => del.mutate()} />} />;
}
