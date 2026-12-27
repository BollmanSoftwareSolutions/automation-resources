import { useApiQuery2 } from './wrap';
import { api } from './client';
export default function Page() {
  const q = useApiQuery2({ queryKey: ['a'], queryFn: () => api.call('/api/query-wrapper2') });
  return <div />;
}
