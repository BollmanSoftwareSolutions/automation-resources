import { useMutation } from '@tanstack/react-query';

import { api } from './client';
export default function Page() {
  const m = useMutation({ mutationFn: () => api.call('/api/mutation-direct') });
  return <button onClick={() => m.mutate()} />;
}
