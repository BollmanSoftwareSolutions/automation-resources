import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
export function Page() {
  const form = useForm();
  const { mutate: verify } = useMutation({ mutationFn: () => fetch('/api/submitwrap', { method: 'POST' }) });
  const onSave = (v: any) => verify(v);
  return <button onClick={() => form.handleSubmit(onSave)()} />;
}
