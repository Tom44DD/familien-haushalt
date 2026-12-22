"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { fetchLinkedMemberSession } from "@/lib/householdDb";
import { mapEmailToMemberId } from "@/lib/householdAuthMap";
import type { FamilyMember, Role } from "@/types/household";

export interface LinkedAccountInfo {
  sessionKey: string;
  memberId: string;
  role: Role;
}

interface UseActiveHouseholdMemberParams {
  sessionKey: string | null;
  supabaseConfigured: boolean;
  userEmail: string | null | undefined;
  members: FamilyMember[];
  selectedUserId: string;
  sessionOverrideUserId: { sessionKey: string; memberId: string } | null;
}

export function useActiveHouseholdMember({
  sessionKey,
  supabaseConfigured,
  userEmail,
  members,
  selectedUserId,
  sessionOverrideUserId,
}: UseActiveHouseholdMemberParams) {
  const [linkedAccount, setLinkedAccount] = useState<LinkedAccountInfo | null>(
    null
  );

  useEffect(() => {
    let active = true;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!sessionKey || !supabaseConfigured || !url || !anonKey) {
      return () => {
        active = false;
      };
    }

    const supabase = createClient(url, anonKey);

    void fetchLinkedMemberSession(supabase)
      .then((linked) => {
        if (!active || !linked) return;
        setLinkedAccount({
          sessionKey,
          memberId: linked.memberId,
          role: linked.role,
        });
      })
      .catch(() => {
        // Fallback auf Email-Mapping unten
      });

    return () => {
      active = false;
    };
  }, [sessionKey, supabaseConfigured]);

  const activeLinkedAccount =
    sessionKey && linkedAccount && linkedAccount.sessionKey === sessionKey
      ? linkedAccount
      : null;

  const mappedSessionMemberId = useMemo(() => {
    if (!sessionKey) return null;
    if (activeLinkedAccount?.memberId) return activeLinkedAccount.memberId;
    return mapEmailToMemberId(userEmail ?? null, members) ?? null;
  }, [sessionKey, activeLinkedAccount, userEmail, members]);

  const isChildAccount = useMemo(() => {
    if (!sessionKey) return false;
    if (activeLinkedAccount) return activeLinkedAccount.role === "child";
    const mappedMember = members.find((m) => m.id === mappedSessionMemberId);
    return mappedMember?.role === "child";
  }, [sessionKey, activeLinkedAccount, members, mappedSessionMemberId]);

  const activeUserId = useMemo(() => {
    if (isChildAccount && mappedSessionMemberId) {
      return mappedSessionMemberId;
    }
    if (
      sessionKey &&
      sessionOverrideUserId &&
      sessionOverrideUserId.sessionKey === sessionKey
    ) {
      return sessionOverrideUserId.memberId;
    }
    if (sessionKey && mappedSessionMemberId) {
      return mappedSessionMemberId;
    }
    return selectedUserId;
  }, [
    isChildAccount,
    sessionKey,
    sessionOverrideUserId,
    mappedSessionMemberId,
    selectedUserId,
  ]);

  const clearLinkedAccount = () => setLinkedAccount(null);

  return {
    linkedAccount,
    activeLinkedAccount,
    mappedSessionMemberId,
    isChildAccount,
    activeUserId,
    clearLinkedAccount,
  };
}