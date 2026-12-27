import { useMutation } from '@tanstack/react-query';

import { api } from './client';
function Btn({ onSave }: any) {
  return <button onClick={() => onSave()} />;
}
export default function Page() {
  const m = useMutation({ mutationFn: () => api.call('/api/mutation-prop') });
  return <Btn onSave={() => m.mutate()} />;
}
