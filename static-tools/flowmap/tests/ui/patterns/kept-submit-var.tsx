import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
export function Page() {
  const form = useForm();
  const { mutate: verify } = useMutation({ mutationFn: () => fetch('/api/submitvar', { method: 'POST' }) });
  const submit = form.handleSubmit(verify);
  return <form onSubmit={submit} />;
}
