import { useMutation } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import { api } from './client';
const C = createContext<any>(undefined);
export function Prov({ children }: any) {
  const m = useMutation({ mutationFn: () => api.call('/api/mutation-ctx-action') });
  const unkit = (id: any) => {
    if (!id) {
      return;
    }
    m.mutate(id);
  };
  return <C.Provider value={{ unkit, n: 1 }}>{children}</C.Provider>;
}
function useCart(): any {
  const context = useContext(C);
  if (context === undefined) {
    throw new Error('x');
  }
  return context;
}
function useSel({ unkit }: any) {
  return { doUnkit: () => unkit(1) };
}
export function Page() {
  const { unkit } = useCart();
  const { doUnkit } = useSel({ unkit });
  return <button onClick={() => doUnkit()} />;
}
