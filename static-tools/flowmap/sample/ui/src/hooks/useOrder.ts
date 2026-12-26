import { useEffect, useState } from 'react';
import { ordersApi } from '@/api/orders';
export function useOrder(id: number) {
  const [order, setOrder] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    async function load() {
      try {
        const data = await ordersApi.get(id);
        setOrder(data);
      } catch (e: any) {
        setError(e.message);
      }
    }
    load();
  }, [id]);
  return { order, error };
}
