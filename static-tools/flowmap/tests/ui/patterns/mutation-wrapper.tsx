import { useApiMutation } from './wrap';
import { api } from './client';
export default function Page() {
  const m = useApiMutation({ mutationFn: () => api.call('/api/mutation-wrapper') });
  return <button onClick={() => m.mutate()} />;
}
