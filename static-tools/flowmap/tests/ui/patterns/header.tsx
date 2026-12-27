import { createContext, useContext, useEffect, useState } from 'react';
const Ctx = createContext<any>(null);
export function HeaderProvider({ children }: any) {
  const [cfg, setCfg] = useState<any>({});
  return (
    <Ctx.Provider value={{ cfg, setCfg }}>
      <button onClick={() => cfg.onBack?.()}>Back</button>
      {children}
    </Ctx.Provider>
  );
}
export function useTopBar(options: any) {
  const { setCfg } = useContext(Ctx);
  useEffect(() => {
    setCfg(options);
  }, [options]);
}
