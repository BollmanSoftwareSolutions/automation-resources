import { useQuery } from '@tanstack/react-query';

import { api } from './client';
export default function Page() {
  const q = useQuery({ queryKey: ['a'], queryFn: () => api.call('/api/query-direct') });
  return <div />;
}
