interface User {
    email: string;
    name: string;
}

export const useAuth = () => {
    const { gqlFetch } = useGql()

    const user = ref<User | null>(null)
    const loading = ref(false)
    const error = ref<string | null>(null)
    const session = useSession()
    // readable copy of the token: only written while NUXT_HTTP_ONLY_SESSION is off, because with it
    // on the proxy strips the token from the response and keeps it in an HttpOnly cookie
    const legacyToken = useCookie<string | null>('token', { sameSite: 'lax' })
    const token = session.token
    const startSession = (issued: string | null | undefined) => {
        if (issued) legacyToken.value = issued
        // the proxy answered with Set-Cookie for the session summary; pick it up
        return session.sync()
    }

    // Initialize from existing token if any
    onMounted(() => {
        // If you want to decode the token to populate user, do it here.
        // For now we only rely on register response to set user email.
        if (!session.loggedIn.value) return
    })

    // Register -> returns user { email }
    const register = async (name: string, email: string, password: string) => {
        loading.value = true
        error.value = null
        try {
            const query = `
                mutation Register($name: String!, $email: String!, $password: String!) {
                    register(name: $name, email: $email, password: $password) {
                        token
                        user { 
                            email
                            name
                        }
                    }
                }
            `
            const data = await gqlFetch<{ 
                register: { 
                    token: string
                    user: { 
                        email: string
                        name: string
                    } 
                } 
            }>(query, { name, email, password })
            
            if (!startSession(data.register.token)) throw new Error('Register failed: no session was started')
            user.value = { 
                email: data.register.user.email,
                name: data.register.user.name 
            }
            return data.register
        } catch (err: any) {
            error.value = err.message || 'Register failed'
            throw err
        } finally {
            loading.value = false
        }
    }

    // Login -> returns token
    const login = async (email: string, password: string) => {
        loading.value = true
        error.value = null
        try {
            const query = `
                mutation Login($email: String!, $password: String!) {
                    login(email: $email, password: $password) {
                        token
                    }
                }
            `
            const { loginEncryptionKey } = await gqlFetch<{ loginEncryptionKey: string }>(
                'query LoginEncryptionKey { loginEncryptionKey }',
            )
            const credentials = await encryptLoginCredentials(email, password, loginEncryptionKey)
            const data = await gqlFetch<{ login: { token: string } }>(query, credentials)
            const info = startSession(data.login.token)
            if (!info) throw new Error('Login failed: no session was started')
            return { role: info.role }
        } catch (err: any) {
            error.value = err.message || 'Login failed'
            throw err
        } finally {
            loading.value = false
        }
    }

    // Logout -> returns boolean
    const logout = async () => {
        loading.value = true
        error.value = null
        try {
            const query = `
                mutation Logout {
                    logout
                }
            `
            const data = await gqlFetch<{ logout: boolean }>(query, {}, { auth: true })
            await session.clear()
            user.value = null
            return data.logout
        } catch (err: any) {
            // Even if API fails, clear local session to be safe
            await session.clear()
            user.value = null
            error.value = err.message || 'Logout failed'
            throw err
        } finally {
            loading.value = false
        }
    }

    // Logout everywhere -> revokes every session of this account, then clears this device
    const logoutAll = async () => {
        loading.value = true
        error.value = null
        try {
            const data = await gqlFetch<{ logoutAllSessions: boolean }>('mutation LogoutAllSessions { logoutAllSessions }', {}, { auth: true })
            await session.clear()
            user.value = null
            return data.logoutAllSessions
        } catch (err: any) {
            error.value = err.message || 'Logout failed'
            throw err
        } finally {
            loading.value = false
        }
    }

    // Refresh token -> returns token
    const refreshToken = async () => {
        loading.value = true
        error.value = null
        try {
            const query = `
                mutation RefreshToken {
                    refreshToken {
                        token
                    }
                }
            `
            const data = await gqlFetch<{ refreshToken: { token: string } }>(query, {}, { auth: true })
            const info = startSession(data.refreshToken?.token)
            return { role: info?.role ?? '' }
        } catch (err: any) {
            error.value = err.message || 'Refresh token failed'
            throw err
        } finally {
            loading.value = false
        }
    }

    return {
        user,
        loading,
        error,
        token,
        loggedIn: session.loggedIn,
        register,
        login,
        logout,
        logoutAll,
        refreshToken,
    }
}