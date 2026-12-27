import { useMutation } from '@tanstack/react-query';
function useActions({ remove }: any) {
  const go = async () => {
    await remove(1);
  };
  return { go };
}
export function PageA() {
  const m = useMutation({ mutationFn: () => fetch('/api/shared-hook-a', { method: 'POST' }) });
  const { go } = useActions({ remove: m.mutateAsync });
  return <button onClick={() => go()}>A</button>;
}
export function PageB() {
  const m = useMutation({ mutationFn: () => fetch('/api/shared-hook-b', { method: 'POST' }) });
  const act = useActions({ remove: m.mutateAsync });
  return <button onClick={act.go}>B</button>;
}
