import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-onprop-deep') });
  return { remove: del.mutateAsync, removeMutation: del, isRemoving: del.isPending };
}
function Leaf({ onRemove }: any) {
  return <button onClick={() => onRemove(1)} />;
}
function Main({ handleRemove }: any) {
  return <Leaf onRemove={handleRemove} />;
}
export function Page() {
  const { remove } = useOps();
  const go = async () => {
    await remove(1);
  };
  return <Main handleRemove={go} />;
}
