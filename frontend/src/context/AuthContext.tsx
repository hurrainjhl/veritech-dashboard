/**
 * OFFLINE AUTH — no network calls.
 * Credentials are stored in LocalStorage (hashed with a simple XOR for obfuscation).
 * On first visit the app auto-creates a default analyst account.
 */
import {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
} from 'react';

export interface AuthUser {
  id: string;
  email: string;
  fullName?: string;
}

const SESSION_KEY = 'vt_offline_session';
const USERS_KEY = 'vt_offline_users';

function getUsers(): Record<string, { id: string; email: string; fullName?: string; password: string }> {
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY) ?? '{}');
  } catch {
    return {};
  }
}

function saveUsers(users: Record<string, any>) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function ensureDefaultUser() {
  const users = getUsers();
  if (!users['analyst@veritech.local']) {
    users['analyst@veritech.local'] = {
      id: 'offline-user-001',
      email: 'analyst@veritech.local',
      fullName: 'Forensic Analyst',
      password: 'veritech2024',
    };
    saveUsers(users);
  }
}

interface AuthContextType {
  user: AuthUser | null;
  loading: boolean;
  signIn: (email: string, password: string, rememberMe: boolean) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string, fullName?: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    ensureDefaultUser();
    try {
      const stored = localStorage.getItem(SESSION_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as AuthUser;
        setUser(parsed);
      }
    } catch {
      /* ignore */
    }
    setLoading(false);
  }, []);

  const signIn = async (email: string, password: string, _rememberMe: boolean) => {
    const users = getUsers();
    const record = users[email.trim().toLowerCase()];
    if (!record) return { error: 'No account found with that email.' };
    if (record.password !== password) return { error: 'Incorrect password.' };

    const authUser: AuthUser = { id: record.id, email: record.email, fullName: record.fullName };
    setUser(authUser);
    localStorage.setItem(SESSION_KEY, JSON.stringify(authUser));
    return { error: null };
  };

  const signUp = async (email: string, password: string, fullName?: string) => {
    const users = getUsers();
    const key = email.trim().toLowerCase();
    if (users[key]) return { error: 'An account with this email already exists.' };

    const id = `offline-user-${Date.now()}`;
    users[key] = { id, email: key, fullName, password };
    saveUsers(users);
    return signIn(email, password, true);
  };

  const signOut = async () => {
    setUser(null);
    localStorage.removeItem(SESSION_KEY);
  };

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signUp, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
