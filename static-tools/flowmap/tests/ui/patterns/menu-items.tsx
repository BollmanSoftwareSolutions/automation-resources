import { useMutation } from '@tanstack/react-query';
import { createMenus } from './actions';
function useOps() {
  const del = useMutation({ mutationFn: () => fetch('/api/menu-delete', { method: 'POST' }) });
  const flag = useMutation({ mutationFn: () => fetch('/api/menu-flag', { method: 'POST' }) });
  const gift = useMutation({ mutationFn: () => fetch('/api/menu-gift', { method: 'POST' }) });
  return { deleteMutation: del, setFlag: flag.mutateAsync, markGift: gift.mutateAsync };
}
export default function Page() {
  const { deleteMutation, setFlag, markGift } = useOps();
  const handleDelete = (): void => {
    deleteMutation.mutate(undefined, { onSettled: () => {} });
  };
  const handleFlag = async (): Promise<void> => {
    try {
      await setFlag();
    } finally {
    }
  };
  const performGift = async (): Promise<void> => {
    await markGift();
  };
  const handleGift = (): void => {
    Promise.resolve().then(() => performGift());
  };
  const { items } = createMenus({
    handleDelete,
    handleFlag: (): void => {
      handleFlag();
    },
    handleGift,
    isGift: false,
    busy: false,
  });
  return (
    <div>
      {items.map((i) => (
        <button key={i.id} onClick={i.onSelect}>
          {i.label}
        </button>
      ))}
    </div>
  );
}
