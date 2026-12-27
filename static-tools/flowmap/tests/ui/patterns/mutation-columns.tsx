import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-columns') });
  return { removeMutation: del, remove: del.mutateAsync };
}
function useColumns({ onDelete }: any) {
  return [{ cell: () => <button onClick={() => onDelete(1)} /> }];
}
export default function Page() {
  const { remove } = useOps();
  const go = () => {
    remove(1);
  };
  const c = useColumns({ onDelete: go });
  return <div>{c.length}</div>;
}
