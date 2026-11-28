"use client";

import { createContext, createElement, useContext, type ReactNode } from "react";

const ActiveWorkspaceContext = createContext<string | null>(null);

export function ActiveWorkspaceProvider({ workspaceId, children }: {
  workspaceId: string | null;
  children: ReactNode;
}) {
  return createElement(ActiveWorkspaceContext.Provider, { value: workspaceId }, children);
}

export function useActiveWorkspaceId() {
  return useContext(ActiveWorkspaceContext);
}
