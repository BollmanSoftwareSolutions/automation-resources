import { request } from './http';
export const ordersApi = {
  get: (id: number) => request(`/orders/${id}`),
  create: (body: unknown) => request('/orders', { method: 'POST', body: JSON.stringify(body) }),
};
export function cancelOrder(id: number) {
  return request(`/orders/${id}`, { method: 'DELETE' });
}
