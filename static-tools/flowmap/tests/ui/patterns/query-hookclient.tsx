import { useQuery } from '@tanstack/react-query';

import { api } from './client';
function useClient() {
  return api;
}
export default function Page() {
  const c = useClient();
  const q = useQuery({ queryKey: ['a'], queryFn: () => c.call('/api/query-hookclient') });
  return <div />;
}
