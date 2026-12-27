import { useQuery } from '@tanstack/react-query';

import { api } from './client';
import React from 'react';
export const Panel = React.memo(function PanelInner() {
  const q = useQuery({ queryKey: ['a'], queryFn: () => api.call('/api/query-forwardref') });
  return <div />;
});
