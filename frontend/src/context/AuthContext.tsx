import {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from 'react';
import { apiJson } from '../services/api';
import {
  clearAccessToken,
  getAccessToken,
  setAccessToken,
  setSessionExpiredHandler,
} from '../services/authSession';

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  fullName?: string;
}

interface ApiUser {
  id: string;
  email: string;
  username: string;
  full_name?: string | null;
}

interface AuthContextType {
  user: AuthUser | null;
  loading: boolean;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string, fullName?: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function mapUser(user: ApiUser): AuthUser {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    fullName: user.full_name ?? undefined,
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Authentication request failed.';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setUser(null);
      setAuthError('Your session expired. Sign in again to continue.');
    });
    return () => setSessionExpiredHandler(null);
  }, []);

  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      const token = getAccessToken();
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const apiUser = await apiJson<ApiUser>('/api/auth/me');
        if (active) setUser(mapUser(apiUser));
      } catch (error: unknown) {
        if (active) {
          setUser(null);
          setAuthError(errorMessage(error));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    setAuthError(null);
    try {
      const token = await apiJson<{ access_token: string }>('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: email.trim(), password }),
      });
      setAccessToken(token.access_token);
      const apiUser = await apiJson<ApiUser>('/api/auth/me');
      setUser(mapUser(apiUser));
      return { error: null };
    } catch (error: unknown) {
      clearAccessToken();
      setUser(null);
      return { error: errorMessage(error) };
    }
  };

  const signUp = async (email: string, password: string, fullName?: string) => {
    setAuthError(null);
    try {
      await apiJson('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password, full_name: fullName?.trim() || null }),
      });
      return signIn(email, password);
    } catch (error: unknown) {
      return { error: errorMessage(error) };
    }
  };

  const signOut = async () => {
    clearAccessToken();
    setUser(null);
    setAuthError(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, authError, signIn, signUp, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
