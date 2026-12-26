import { useOrder } from '../hooks/useOrder';
import { cancelOrder } from '../api/orders';
export function OrderPage({ id }: { id: number }) {
  const { order } = useOrder(id);
  const onCancel = async () => {
    if (!window.confirm('Cancel this order?')) return;
    await cancelOrder(id);
  };
  return <section><h1>{order?.orderId}</h1><button onClick={onCancel}>Cancel order</button></section>;
}
