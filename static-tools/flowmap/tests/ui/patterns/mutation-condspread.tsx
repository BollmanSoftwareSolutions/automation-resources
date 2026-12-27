import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-condspread') });
  return { removeMutation: del, remove: del.mutateAsync };
}
function Main({ onDelete }: any) {
  return <button onClick={onDelete} />;
}
export default function Page({ mobile }: any) {
  const { remove } = useOps();
  const go = () => {
    remove(1);
  };
  return <Main {...(mobile ? { onDelete: go } : {})} />;
}
