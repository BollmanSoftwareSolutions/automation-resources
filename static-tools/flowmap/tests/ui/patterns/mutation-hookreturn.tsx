import { useMutation } from '@tanstack/react-query';

import { api } from './client';
function useSave() {
  return useMutation({ mutationFn: () => api.call('/api/mutation-hookreturn') });
}
export default function Page() {
  const m = useSave();
  return <button onClick={() => m.mutate()} />;
}
