import { useQuery } from '@tanstack/react-query';

import { api } from './client';
export const queries = {
  list: (id: string) => ({ queryKey: ['a'], queryFn: () => api.call('/api/query-factory') }),
};
export default function Page() {
  const q = useQuery(queries.list('1'));
  return <div />;
}
