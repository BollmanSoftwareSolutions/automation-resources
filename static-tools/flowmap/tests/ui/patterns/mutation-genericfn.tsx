import { useMutation } from '@tanstack/react-query';

import { api, getApi } from './client';
export default function Page() {
  const m = useMutation<any, Error, any>({
    mutationFn: async (v) => getApi().call('/api/mutation-genericfn'),
  });
  const click = async () => {
    try {
      await m.mutateAsync(1);
    } catch {}
  };
  return <button onClick={click} />;
}
