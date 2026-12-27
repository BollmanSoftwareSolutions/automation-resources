import { useQueries } from '@tanstack/react-query';

import { api } from './client';
export default function Page() {
  const q = useQueries({ queries: [{ queryKey: ['a'], queryFn: () => api.call('/api/query-queries') }] });
  return <div />;
}
