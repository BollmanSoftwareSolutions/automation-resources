import { useMutation } from '@tanstack/react-query';
import { api } from './client';
async function run(o: any) {
  await o.save();
}
export function Page() {
  const del = useMutation({ mutationFn: () => api.call('/api/mutation-paramobj') });
  return <button onClick={() => run({ save: del.mutateAsync })} />;
}
