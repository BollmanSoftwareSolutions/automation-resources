import { createContext, useContext } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useApiQuery, useApiMutation } from './wrap';
const Ctx = createContext<any>(null);
export function Prov({ children }: any) {
  const add = useMutation({
    mutationFn: () => fetch('/api/context-add', { method: 'POST' }),
    onSuccess: () => {
      fetch('/api/context-after');
    },
  });
  const del = useApiMutation({ mutationFn: () => fetch('/api/context-del', { method: 'DELETE' }) });
  return <Ctx.Provider value={{ add, remove: del.mutate, pending: add.isPending }}>{children}</Ctx.Provider>;
}
const useCart = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('x');
  return c;
};
export function Page() {
  const a = useApiQuery({ queryKey: ['one'], queryFn: () => fetch('/api/context-one') });
  const b = useApiQuery({ queryKey: ['two'], queryFn: () => fetch('/api/context-two') });
  const cart = useCart();
  const { remove } = useCart();
  return (
    <div>
      <button onClick={() => cart.add.mutate()}>Add</button>
      <button onClick={remove}>Del</button>
    </div>
  );
}
