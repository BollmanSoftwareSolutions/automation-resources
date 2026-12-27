import { useMutation } from '@tanstack/react-query';

import { api } from './client';
import { createContext, useContext } from 'react';
const C = createContext<any>(null);
export function Prov({ children }: any) {
  const m = useMutation({ mutationFn: () => api.call('/api/mutation-context') });
  return <C.Provider value={{ m }}>{children}</C.Provider>;
}
export function Page() {
  const { m } = useContext(C);
  return <button onClick={() => m.mutate()} />;
}
