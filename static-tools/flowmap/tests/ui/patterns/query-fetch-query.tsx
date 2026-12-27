import { useQueryClient } from '@tanstack/react-query';

import { api } from './client';
export default function Page() {
  const qc = useQueryClient();
  return (
    <button
      onClick={() => qc.fetchQuery({ queryKey: ['a'], queryFn: () => api.call('/api/query-fetch-query') })}
    />
  );
}
