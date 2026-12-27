import { useQuery } from '@tanstack/react-query';

import { api, Api } from './client';
const load = async () => {
  const c = new Api();
  return c.call('/api/query-client-in-fn');
};
export default function Page() {
  const q = useQuery({ queryKey: ['a'], queryFn: load });
  return <div />;
}
