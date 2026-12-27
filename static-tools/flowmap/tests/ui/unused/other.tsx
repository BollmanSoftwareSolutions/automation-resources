export const o: any = { getDetails: 1, list: 2 };
export function Z() {
  const mutation: any = o;
  return (
    <div>
      {o.getDetails}
      {o.list}
      {mutation.searchMutation}
      {String(o.searchCodes())}
    </div>
  );
}
