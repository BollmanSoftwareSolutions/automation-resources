import { useMutation } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-dyn-named') });
  return { removeMutation: del, remove: del.mutateAsync };
}
const Main = dynamic(() => import('./lz1').then((mod) => mod.Named));
export default function Page() {
  const { remove } = useOps();
  const go = () => {
    remove(1);
  };
  return <Main handleX={go} />;
}
