import { useQuery, queryOptions } from '@tanstack/react-query';

import { api } from './client';
const opts = queryOptions({ queryKey: ['a'], queryFn: () => api.call('/api/query-optspread') });
export default function Page() {
  const q = useQuery({ ...opts, enabled: true });
  return <div />;
}
