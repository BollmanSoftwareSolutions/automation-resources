import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ordersApi } from '../api/orders';
export default function NewOrderForm() {
  const [created, setCreated] = useState<any>(null);
  const [lines] = useState([]);
  const createOrder = useMutation({
    mutationFn: (body: unknown) => ordersApi.create(body),
    onSuccess: (order) => setCreated(order),
  });
  function handleSubmit(e: any) {
    e.preventDefault();
    createOrder.mutate({ customerId: 1, lines });
  }
  return <form onSubmit={handleSubmit}>{created?.orderId}<button>Place order</button></form>;
}
