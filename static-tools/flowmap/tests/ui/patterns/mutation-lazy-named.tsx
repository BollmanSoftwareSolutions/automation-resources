import { useMutation } from '@tanstack/react-query';
import { lazy } from 'react';
import { api } from './client';
function useOps(): any {
  const del = useMutation<any, Error, any>({ mutationFn: () => api.call('/api/mutation-lazy-named') });
  return { removeMutation: del, remove: del.mutateAsync };
}
const Main = lazy(() => import('./lz2').then((m) => ({ default: m.Sec2 })));
export default function Page() {
  const { remove } = useOps();
  const go = () => {
    remove(1);
  };
  return <Main handleX={go} />;
}
