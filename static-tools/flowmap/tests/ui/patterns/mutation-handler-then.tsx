import { useMutation } from '@tanstack/react-query';
import { api } from './client';
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-handler-then') });
  const go = () => {
    new Promise<void>((r) => r()).then(async () => {
      await del.mutateAsync();
    });
  };
  return <button onClick={go} />;
}
