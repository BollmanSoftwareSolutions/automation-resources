import { useMutation } from '@tanstack/react-query';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-layers2') });
  return { removeMutation: del, remove: del.mutateAsync, busy: del.isPending };
}
function Leaf({ handleX }: any) {
  return <button onClick={handleX} />;
}
function L1({ handleX }: any) {
  return <Leaf handleX={handleX} />;
}
export default function Page() {
  const { remove, removeMutation } = useOps();
  const start = () => {};
  const stop = () => {};
  const handleDelete = (): void => {
    start();
    removeMutation.mutate([1], {
      onSuccess: () => {
        stop();
      },
      onSettled: () => {
        stop();
      },
    });
  };
  const perform = async (n: boolean): Promise<void> => {
    start();
    try {
      await remove(n);
    } finally {
      stop();
    }
  };
  const handleGift = (): void => {
    if (start) {
      perform(false);
      return;
    }
    Promise.resolve().then(() => perform(true));
  };
  return <L1 handleX={handleDelete} />;
}
