// Shaped like a generated NSwag client
export class Api {
  constructor(
    private baseUrl = '',
    private http: { fetch(url: any, init?: any): Promise<any> } = window as any,
  ) {}
  call(path: string) {
    return this.http.fetch(this.baseUrl + path, { method: 'GET' });
  }
}
export const api = new Api();
export function getApi() {
  return new Api();
}
