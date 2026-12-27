import { useQuery } from '@tanstack/react-query';

import { api } from './client';
function useThing() {
  return useQuery({
    queryKey: ['a'],
    queryFn: async () => {
      const r = await api.call('/api/query-customhook');
      return r;
    },
  });
}
export default function Page() {
  const q = useThing();
  return <div />;
}
