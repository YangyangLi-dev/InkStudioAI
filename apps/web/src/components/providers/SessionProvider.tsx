"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { useSession } from "../../hooks/useSession";

interface SessionContextValue {
  session: Session | null;
  user: User | null;
  loading: boolean;
}

const SessionContext = createContext<SessionContextValue>({
  session: null,
  user: null,
  loading: true,
});

/**
 * Provides Supabase session state to the component tree.
 * Wrap the app (or layout) with this provider to access auth state via useSessionContext.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const sessionState = useSession();

  return (
    <SessionContext.Provider value={sessionState}>
      {children}
    </SessionContext.Provider>
  );
}

/**
 * Hook to consume the SessionContext.
 * Must be used within a <SessionProvider>.
 */
export function useSessionContext(): SessionContextValue {
  return useContext(SessionContext);
}
