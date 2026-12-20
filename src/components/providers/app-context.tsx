"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export interface AppBit {
  id: string;
  name: string;
  slug: string;
  description: string;
  color: string;
  icon: string;
  isArchived: boolean;
}

export interface AppMember {
  id: string;
  username: string;
  fullName: string;
  avatarColor: string;
  associationRole: "secretary" | "core_member" | "member";
  joinedAt?: string;
  bitRoles: Array<{ bitId: string; role: "coordinator" | "member" | "mentor" }>;
}

export interface AppTerm {
  id: string;
  name: string;
  startDate: string;
  endDate: string | null;
  isActive: boolean;
}

export interface AppAssociation {
  id: string;
  slug: string;
  name: string;
  description: string;
  role: "secretary" | "core_member" | "member";
}

export interface AppCircle {
  id: string;
  parentId: string | null;
  kind: "association" | "bit" | "event" | "workgroup";
  title: string;
  description: string;
  slug: string | null;
  termId: string | null;
  depth: number;
  ownerId: string;
  ownerTitle?: string;
  status: "active" | "completed" | "archived";
  isDirectOwner: boolean;
  isAncestorOwner: boolean;
  isMember: boolean;
  mentoredRoleIds: string[];
  permissions: {
    canView: boolean;
    canManageCircle: boolean;
  };
}

export interface AppMeContext {
  user: {
    id: string;
    username: string;
    fullName: string;
    email: string;
    avatarColor: string;
    mustChangePassword: boolean;
  };
  association: AppAssociation;
  associations: AppAssociation[];
  terms: AppTerm[];
  activeTerm: AppTerm | null;
  demoSwitcherEnabled: boolean;
  aiStatus: {
    connected: boolean;
    provider: "gemini" | "openai";
    source: "db" | "env" | "none";
  };
  unreadMessagesCount: number;
  permissions: {
    associationRole: "secretary" | "core_member" | "member";
    isSecretary: boolean;
    isCoreCircle?: boolean;
    isAssociationMember?: boolean;
    coordinatedBitIds: string[];
    coordinatedEventIds?: string[];
    memberBitIds: string[];
    memberCircleIds?: string[];
    mentorBitIds: string[];
    mentorTagIds?: string[];
    mentoredRoleIds?: string[];
    coreCircleUserIds?: string[];
    canViewAssociationOverview?: boolean;
    canViewAllTasks?: boolean;
    canViewMeetings?: boolean;
    canManageBits: boolean;
    canManageTerms: boolean;
    canManageInvites: boolean;
    canViewAnyWorkload: boolean;
    canCreateAnyMeeting: boolean;
    canManageStandaloneTasks?: boolean;
    canViewTrash?: boolean;
    canUseAi?: boolean;
  };
  bits: AppBit[];
  circles: AppCircle[];
  members: AppMember[];
}

interface AppContextValue {
  me: AppMeContext | null;
  loading: boolean;
  selectedTermId: string | null;
  setSelectedTermId: (termId: string) => void;
  refreshMe: () => Promise<void>;
  switchAssociation: (id: string) => Promise<void>;
  switchDemoUser: (username: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue>({
  me: null,
  loading: true,
  selectedTermId: null,
  setSelectedTermId: () => {},
  refreshMe: async () => {},
  switchAssociation: async () => {},
  switchDemoUser: async () => {},
});

export function AppProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [me, setMe] = useState<AppMeContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTermId, setSelectedTermId] = useState<string | null>(null);

  const refreshMe = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (!res.ok) return;
      const raw = await res.json();
      let resolvedMembers: AppMember[] = Array.isArray(raw.members) ? raw.members : [];
      if (resolvedMembers.length === 0) {
        const memRes = await fetch("/api/members", { cache: "no-store" }).catch(() => null);
        if (memRes?.ok) {
          const md = await memRes.json().catch(() => ({}));
          if (Array.isArray(md.members)) resolvedMembers = md.members;
        }
      }
      const circles: Array<{
        id: string;
        kind: string;
        title: string;
        slug?: string | null;
        description?: string;
        status?: string;
        isDirectOwner?: boolean;
        isMember?: boolean;
        mentoredRoleIds?: string[];
      }> = Array.isArray(raw.circles) ? raw.circles : [];
      const bitCircles = circles.filter((c) => c.kind === "bit");
      const bitPalette: Record<string, string> = {
        bitmedia: "#EC4899",
        bitchallenge: "#254EDB",
        bitlearn: "#0D9488",
        bitroad: "#D97706",
        bitalk: "#7C3AED",
        zerobit: "#475569",
      };
      const bits: AppBit[] = Array.isArray(raw.bits)
        ? raw.bits
        : bitCircles.map((c) => ({
            id: c.id,
            name: c.title,
            slug: c.slug || c.id,
            description: c.description || "",
            color: bitPalette[(c.slug || "").toLowerCase()] ?? "#254EDB",
            icon: "layers",
            isArchived: c.status !== "active",
          }));

      const isSecretary = Boolean(raw.permissions?.isSecretary ?? raw.isSecretary);
      const coordinatedBitIds: string[] =
        raw.permissions?.coordinatedBitIds ??
        bitCircles.filter((c) => c.isDirectOwner).map((c) => c.id);
      const memberBitIds: string[] =
        raw.permissions?.memberBitIds ??
        bitCircles.filter((c) => c.isMember).map((c) => c.id);
      const mentorTagIds: string[] =
        raw.permissions?.mentorTagIds ??
        circles.flatMap((c) => c.mentoredRoleIds ?? []);
      const isCoreCircle = Boolean(
        raw.permissions?.isCoreCircle ?? (isSecretary || coordinatedBitIds.length > 0)
      );
      const associationRole: "secretary" | "core_member" | "member" =
        raw.permissions?.associationRole ??
        (isSecretary ? "secretary" : isCoreCircle ? "core_member" : "member");

      const association: AppAssociation = raw.association
        ? {
            id: raw.association.id,
            slug: raw.association.slug ?? "bitok",
            name: raw.association.name ?? raw.association.title ?? "بیتوک",
            description: raw.association.description ?? "",
            role: raw.association.role ?? associationRole,
          }
        : {
            id: "bitok",
            slug: "bitok",
            name: "بیتوک",
            description: "",
            role: associationRole,
          };

      const terms: AppTerm[] = Array.isArray(raw.terms) ? raw.terms : [];
      const data: AppMeContext = {
        user: {
          id: raw.user?.id ?? "",
          username: raw.user?.username ?? "",
          fullName: raw.user?.fullName ?? "",
          email: raw.user?.email ?? "",
          avatarColor: raw.user?.avatarColor ?? "#254EDB",
          mustChangePassword: Boolean(raw.user?.mustChangePassword),
        },
        association,
        associations: Array.isArray(raw.associations) ? raw.associations : [association],
        terms,
        activeTerm: raw.activeTerm ?? terms.find((t) => t.isActive) ?? null,
        demoSwitcherEnabled: Boolean(raw.demoSwitcherEnabled),
        aiStatus: raw.aiStatus ?? { connected: false, provider: "gemini", source: "none" },
        unreadMessagesCount: Number(raw.unreadMessagesCount ?? 0),
        permissions: raw.permissions ?? {
          associationRole,
          isSecretary,
          isCoreCircle,
          isAssociationMember: true,
          coordinatedBitIds,
          memberBitIds,
          mentorBitIds: [],
          mentorTagIds,
          coreCircleUserIds: [],
          canViewAssociationOverview: isCoreCircle,
          canViewAllTasks: isSecretary,
          canViewMeetings: true,
          canManageBits: isSecretary,
          canManageTerms: isSecretary,
          canManageInvites: Boolean(raw.canManageInvites),
          canViewAnyWorkload: isCoreCircle,
          canCreateAnyMeeting: isCoreCircle,
        },
        bits,
        circles: circles as AppCircle[],
        members: resolvedMembers,
      };
      setMe(data);
      setSelectedTermId((prev) => {
        if (prev && data.terms.some((t) => t.id === prev)) return prev;
        return data.activeTerm?.id ?? data.terms[0]?.id ?? null;
      });
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const switchAssociation = async (id: string) => {
    const res = await fetch(`/api/associations/${id}/switch`, {
      method: "POST",
    });
    if (res.ok) {
      setSelectedTermId(null);
      await refreshMe();
      router.refresh();
    }
  };

  const switchDemoUser = async (username: string) => {
    const res = await fetch("/api/auth/demo-switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username }),
    });
    if (res.ok) {
      setSelectedTermId(null);
      await refreshMe();
      router.refresh();
    }
  };

  return (
    <AppContext.Provider
      value={{
        me,
        loading,
        selectedTermId,
        setSelectedTermId,
        refreshMe,
        switchAssociation,
        switchDemoUser,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  return useContext(AppContext);
}