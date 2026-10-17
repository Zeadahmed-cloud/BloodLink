import { createContext, PropsWithChildren, useContext, useMemo, useState } from 'react';
import type { AppRole } from '@/types/roles';

type RoleContextValue = {
  role: AppRole | null;
  enterPreview: (role: AppRole) => void;
  signOut: () => void;
};

const RoleContext = createContext<RoleContextValue | null>(null);

export function RoleProvider({ children }: PropsWithChildren) {
  const [role, setRole] = useState<AppRole | null>(null);
  const value = useMemo(
    () => ({
      role,
      enterPreview: (nextRole: AppRole) => setRole(nextRole),
      signOut: () => setRole(null),
    }),
    [role],
  );

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}

export function useRole() {
  const value = useContext(RoleContext);
  if (!value) throw new Error('useRole must be used inside RoleProvider.');
  return value;
}
