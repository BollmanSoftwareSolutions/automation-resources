import { useQuery, queryOptions } from '@tanstack/react-query';

import { api } from './client';
const opts = () => queryOptions({ queryKey: ['a'], queryFn: () => api.call('/api/query-options') });
export default function Page() {
  const q = useQuery(opts());
  return <div />;
}
