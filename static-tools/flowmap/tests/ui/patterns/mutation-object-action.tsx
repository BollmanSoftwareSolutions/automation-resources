import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function Menu({ items }: any) {
  return <div />;
}
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-object-action') });
  const items = [{ label: 'x', onClick: () => del.mutate() }];
  return <Menu items={items} />;
}
