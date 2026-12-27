import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useFlow({ save }: any) {
  return {
    go: async () => {
      await save();
    },
  };
}
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-hook-opts-param') });
  const { go } = useFlow({ save: () => del.mutateAsync() });
  return <button onClick={go} />;
}
