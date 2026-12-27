import { useQuery, skipToken } from '@tanstack/react-query';

import { api } from './client';
export default function Page({ id }: any) {
  const q = useQuery({ queryKey: ['a'], queryFn: id ? () => api.call('/api/query-ternary') : skipToken });
  return <div />;
}
