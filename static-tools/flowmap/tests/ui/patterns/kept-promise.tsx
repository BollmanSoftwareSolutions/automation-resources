import { useMutation } from '@tanstack/react-query';
export function Page() {
  const m = useMutation({ mutationFn: () => fetch('/api/promise', { method: 'POST' }) });
  const go = (): Promise<void> => {
    return new Promise((resolve) => {
      m.mutate(undefined, {
        onSettled: () => {
          resolve();
        },
      });
    });
  };
  return (
    <button
      onClick={() => {
        void go();
      }}
    >
      x
    </button>
  );
}
