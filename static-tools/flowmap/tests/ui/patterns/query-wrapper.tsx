import { useApiQuery } from './wrap';
import { api } from './client';
export default function Page() {
  const q = useApiQuery({ queryKey: ['a'], queryFn: () => api.call('/api/query-wrapper') });
  return <div />;
}
