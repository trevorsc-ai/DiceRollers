"use client";

import { createContext, useContext } from "react";

const CurrentUserContext = createContext<string | null>(null);

/** Signed-in user id from the server layout, so client views skip auth.getUser(). */
export function CurrentUserProvider({
  userId,
  children,
}: {
  userId: string;
  children: React.ReactNode;
}) {
  return <CurrentUserContext.Provider value={userId}>{children}</CurrentUserContext.Provider>;
}

export function useCurrentUserId(): string | null {
  return useContext(CurrentUserContext);
}
