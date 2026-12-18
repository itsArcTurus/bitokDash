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

export type Circle = {termId:string|null;id:string;title:string;description:string;kind:string;parentId:string|null;ownerId:string;status:string;isMember:boolean;isDirectOwner:boolean;mentoredRoleIds:string[];permissions:{canView:boolean;canManageCircle:boolean}}
export interface AppMeContext {
  circles: Circle[];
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
    memberBitIds: string[];
    mentorBitIds: string[];
    mentorTagIds?: string[];
    coreCircleUserIds?: string[];
    canViewAssociationOverview?: boolean;
    canViewAllTasks?: boolean;
    canViewMeetings?: boolean;
    canManageBits: boolean;
    canManageTerms: boolean;
    canManageInvites: boolean;
    canViewAnyWorkload: boolean;
    canCreateAnyMeeting: boolean;
  };
  bits: AppBit[];
  members: AppMember[];
}

interface AppContextValue {
  me: AppMeContext | null;
  loading: boolean;
  loadError: string | null;
  selectedTermId: string | null;
  setSelectedTermId: (termId: string) => void;
  refreshMe: () => Promise<void>;
  switchAssociation: (id: string) => Promise<void>;
  switchDemoUser: (username: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue>({
  me: null,
  loading: true,
  loadError: null,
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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedTermId, setSelectedTermId] = useState<string | null>(null);

  const refreshMe = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("Failed to load account");
      const raw = await res.json();
      const circles: Circle[] = raw.circles ?? [];
      const bits = circles.filter(c=>c.kind==="bit");
      const data: AppMeContext = {...raw,circles,user:{...raw.user,avatarColor:"#55349a"},association:{...raw.association,name:raw.association?.title || "بیتوک"},associations:[],terms:[...(raw.terms??[]),...(raw.terms?.length&&circles.some(c=>c.kind==='event'&&!c.termId)?[{id:'legacy',name:'بدون دوره',startDate:'',endDate:null,isActive:false}]:[])],bits:bits.map(c=>({...c,name:c.title})),members:[],permissions:{isSecretary:raw.isSecretary,canManageInvites:raw.canManageInvites===true,coordinatedBitIds:bits.filter(c=>c.isDirectOwner).map(c=>c.id),memberBitIds:bits.filter(c=>c.isMember).map(c=>c.id),mentorBitIds:[],mentorTagIds:circles.flatMap(c=>c.mentoredRoleIds)}};
      setMe(data);
      setSelectedTermId((prev) => {
        if (prev && data.terms.some((t) => t.id === prev)) return prev;
        return data.activeTerm?.id ?? data.terms[0]?.id ?? null;
      });
    } catch {
      setLoadError("اطلاعات سامانه بارگذاری نشد. دوباره تلاش کنید.");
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
        loadError,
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
