import { useAuth } from '~/composables/useAuth'

interface AuthService {
    login: (email: string, password: string) => Promise<{ role: string }>;
    register: (name: string, email: string, password: string) => Promise<{ token: string; user: { email: string; name: string } }>;
    logout: () => void;
    logoutAll: () => Promise<boolean>;
    refreshToken: () => Promise<{ role: string }>;
    user: Ref<{ email: string; name: string } | null>;
    loading: Ref<boolean>;
    error: Ref<string | null>;
    token: Readonly<Ref<string | null>>;
    loggedIn: Readonly<Ref<boolean>>;
}

export const useAuthService = (): AuthService => {
    const auth = useAuth()
    
    return {
        login: auth.login,
        register: auth.register,
        logout: auth.logout,
        logoutAll: auth.logoutAll,
        refreshToken: auth.refreshToken,
        user: auth.user,
        loading: auth.loading,
        error: auth.error,
        token: auth.token,
        loggedIn: auth.loggedIn
    }
}

// Export the function itself, not the result of calling it
export default useAuthService
