type Opts = {
  handleDelete: () => void;
  handleFlag: () => void;
  handleGift: () => void;
  isGift: boolean;
  busy: boolean;
};
export function createMenus(options: Opts): { items: any[]; more: any[] } {
  const items = createItemActions(options);
  return { items, more: createMoreActions({ ...options, busy: false }) };
}
export function createItemActions(options: Opts): any[] {
  return [
    { id: 'delete', label: 'Delete Item(s)', onSelect: options.handleDelete, disabled: options.busy },
    {
      id: 'flag',
      label: 'Flag',
      onSelect: (): void => {
        options.handleFlag();
      },
    },
  ];
}
const createMoreActions = ({ handleGift, isGift }: Opts): any[] => [
  { id: 'gift', label: isGift ? 'Unmark Gift' : 'Mark Gift', onSelect: handleGift },
];
