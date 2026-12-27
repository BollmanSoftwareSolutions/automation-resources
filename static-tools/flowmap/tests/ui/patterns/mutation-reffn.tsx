import { useEffect, useRef } from 'react';
import { api } from './client';
function useFlow() {
  async function check() {
    await api.call('/api/mutation-reffn');
  }
  return { check };
}
export function Page() {
  const { check } = useFlow();
  const r = useRef(check);
  r.current = check;
  useEffect(() => {
    void r.current();
  }, []);
  return <div />;
}
