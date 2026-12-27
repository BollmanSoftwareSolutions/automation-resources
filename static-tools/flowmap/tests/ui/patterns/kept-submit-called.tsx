import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
export function Page() {
  const form = useForm();
  const m = useMutation({ mutationFn: () => fetch('/api/submit', { method: 'POST' }) });
  const save = async (v: any) => {
    await m.mutateAsync();
  };
  return (
    <form
      onSubmit={(e) => {
        e.stopPropagation();
        void form.handleSubmit(save)(e);
      }}
    />
  );
}
