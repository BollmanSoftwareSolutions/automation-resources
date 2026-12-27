import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps() {
  const { mutateAsync, isPending } = useMutation({ mutationFn: () => api.call('/api/mutation-try-result') });
  return { isPending, remove: mutateAsync };
}
export function Page() {
  const ops = useOps();
  return (
    <button
      onClick={async () => {
        const r = await ops.remove();
      }}
    />
  );
}
