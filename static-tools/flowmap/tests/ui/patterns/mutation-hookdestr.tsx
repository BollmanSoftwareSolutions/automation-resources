import { useMutation } from '@tanstack/react-query';

import { api } from './client';
function useSave() {
  return useMutation({ mutationFn: () => api.call('/api/mutation-hookdestr') });
}
export default function Page() {
  const { mutateAsync: save } = useSave();
  return <button onClick={() => save()} />;
}
