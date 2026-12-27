import { useMutation } from '@tanstack/react-query';
import { useCallback, useMemo, createContext, useContext } from 'react';
import { api } from './client';
const C = createContext<any>(null);
function useOps() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-ctx-from-hook') });
  const remove = useCallback(() => del.mutate(), [del]);
  return { remove };
}
export function Prov({ children }: any) {
  const ops = useOps();
  const value = useMemo(() => ({ ...ops, n: 1 }), [ops]);
  return <C.Provider value={value}>{children}</C.Provider>;
}
export function Page() {
  const { remove } = useContext(C);
  return <button onClick={() => remove()} />;
}
