import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  ApiError,
  AuthUser,
  getMeRequest,
  loginRequest,
  refreshRequest,
  registerRequest,
} from '../api/auth.api';

const ACCESS_TOKEN_KEY = 'zalvantic_access_token';
const REFRESH_TOKEN_KEY = 'zalvantic_refresh_token';

interface AuthContextValue {
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  fetchCurrentUser: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    localStorage.getItem(ACCESS_TOKEN_KEY)
  );
  const [refreshToken, setRefreshToken] = useState<string | null>(() =>
    localStorage.getItem(REFRESH_TOKEN_KEY)
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const clearSession = useCallback(() => {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    setAccessToken(null);
    setRefreshToken(null);
    setUser(null);
  }, []);

  const persistTokens = useCallback((nextAccessToken: string, nextRefreshToken: string) => {
    localStorage.setItem(ACCESS_TOKEN_KEY, nextAccessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, nextRefreshToken);
    setAccessToken(nextAccessToken);
    setRefreshToken(nextRefreshToken);
  }, []);

  const fetchCurrentUser = useCallback(async (): Promise<AuthUser | null> => {
    const storedAccess = localStorage.getItem(ACCESS_TOKEN_KEY);
    const storedRefresh = localStorage.getItem(REFRESH_TOKEN_KEY);

    if (!storedAccess && !storedRefresh) {
      clearSession();
      return null;
    }

    if (storedAccess) {
      try {
        const { user: currentUser } = await getMeRequest(storedAccess);
        setUser(currentUser);
        return currentUser;
      } catch (err) {
        if (!(err instanceof ApiError) || err.status !== 401) {
          throw err;
        }
      }
    }

    // Attempt silent refresh on 401 or when only refresh token is present
    if (!storedRefresh) {
      clearSession();
      return null;
    }

    try {
      const { accessToken: refreshedAccessToken } = await refreshRequest(storedRefresh);
      localStorage.setItem(ACCESS_TOKEN_KEY, refreshedAccessToken);
      setAccessToken(refreshedAccessToken);

      const { user: currentUser } = await getMeRequest(refreshedAccessToken);
      setUser(currentUser);
      return currentUser;
    } catch {
      clearSession();
      return null;
    }
  }, [clearSession]);

  useEffect(() => {
    let active = true;

    const bootstrapAuth = async () => {
      try {
        await fetchCurrentUser();
      } catch {
        if (active) {
          clearSession();
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    };

    void bootstrapAuth();

    return () => {
      active = false;
    };
  }, [fetchCurrentUser, clearSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await loginRequest({ email, password });
      persistTokens(data.accessToken, data.refreshToken);
      setUser(data.user);
    },
    [persistTokens]
  );

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      const data = await registerRequest({ name, email, password });
      persistTokens(data.accessToken, data.refreshToken);
      setUser(data.user);
    },
    [persistTokens]
  );

  const logout = useCallback(() => {
    clearSession();
  }, [clearSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken,
        refreshToken,
        isAuthenticated: Boolean(user && accessToken),
        isLoading,
        login,
        register,
        logout,
        fetchCurrentUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
