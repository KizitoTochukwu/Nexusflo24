import AsyncStorage from "@react-native-async-storage/async-storage";
import { useGlobalSearchParams } from "expo-router";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  ApiError,
  getMobileAccount,
  type GetMobileAccountOutput,
} from "./api.gen";
import { supabase } from "../integrations/supabase/client";
import { getAccessToken } from "./api-auth";
import { applySampleDataParam, sampleAccount } from "./sample-data";

const WORKSPACE_KEY = "nexusflo24.workspace";
const ONBOARDED_KEY = "nexusflo24.onboarded";

type Status = "loading" | "signedOut" | "ready" | "error";
type Workspace = GetMobileAccountOutput["workspaces"][number];

interface Session {
  status: Status;
  // Null until storage has answered whether the welcome screens were seen.
  onboarded: boolean | null;
  account: GetMobileAccountOutput | null;
  workspace: Workspace | null;
  selectWorkspace: (id: string) => void;
  finishOnboarding: () => void;
  reload: () => void;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [account, setAccount] = useState<GetMobileAccountOutput | null>(null);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [onboarded, setOnboarded] = useState<boolean | null>(null);

  // Store screenshots: the made-up account stands in for the signed-in one while the mode is on.
  const sample = applySampleDataParam(
    useGlobalSearchParams()["lovable-sample-data"],
  );

  const reload = useCallback(() => {
    setStatus("loading");
    void (async () => {
      try {
        if (!(await getAccessToken())) return setStatus("signedOut");
        const next = await getMobileAccount();
        const saved = await AsyncStorage.getItem(WORKSPACE_KEY);
        setAccount(next);
        setWorkspaceId(
          next.workspaces.some((w) => w.id === saved)
            ? saved
            : (next.workspaces[0]?.id ?? null),
        );
        setStatus("ready");
      } catch (error) {
        setStatus(
          error instanceof ApiError && error.status === 401
            ? "signedOut"
            : "error",
        );
      }
    })();
  }, []);

  useEffect(() => {
    reload();
    // Signing in or out anywhere (password, Google, another tab) swaps the account on screen.
    let known: string | null | undefined;
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "INITIAL_SESSION") return;
      const id = next?.user.id ?? null;
      if (known === undefined) {
        known = id;
        if (event === "INITIAL_SESSION") return;
      } else if (known === id) return;
      known = id;
      // Deferred: the auth client must finish its own update before another call reads the session.
      setTimeout(() => {
        if (!id) {
          setAccount(null);
          setStatus("signedOut");
        } else reload();
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, [reload]);

  useEffect(() => {
    AsyncStorage.getItem(ONBOARDED_KEY).then(
      (value) => setOnboarded(value === "1"),
      () => setOnboarded(false),
    );
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setAccount(null);
    setStatus("signedOut");
  }, []);

  const value = useMemo<Session>(
    () =>
      sample
        ? {
            status: "ready",
            onboarded: true,
            account: sampleAccount,
            workspace: sampleAccount.workspaces[0] ?? null,
            selectWorkspace: () => {},
            finishOnboarding: () => {},
            reload: () => {},
            signOut: async () => {},
          }
        : {
            status,
            onboarded,
            account,
            workspace:
              account?.workspaces.find((w) => w.id === workspaceId) ?? null,
            selectWorkspace: (id) => {
              setWorkspaceId(id);
              void AsyncStorage.setItem(WORKSPACE_KEY, id);
            },
            finishOnboarding: () => {
              setOnboarded(true);
              void AsyncStorage.setItem(ONBOARDED_KEY, "1");
            },
            reload,
            signOut,
          },
    [sample, status, onboarded, account, workspaceId, reload, signOut],
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession needs SessionProvider");
  return session;
}
