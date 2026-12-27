import { useQuery, useMutation } from '@tanstack/react-query';
export function useApiQuery<T>(options: any) {
  return useQuery({ retry: false, ...options });
}
export function useApiQuery2(o: any) {
  return useQuery({ queryKey: o.queryKey, queryFn: o.queryFn });
}
export function useApiMutation(options: any) {
  return useMutation({ ...options });
}
