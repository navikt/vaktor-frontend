import { createContext, useContext, ReactNode, useState, useEffect } from 'react'
import { User } from '../types/types'

type authContextType = {
    user: User
    refreshUser: () => Promise<void>
}

const authContextDefaultValues: authContextType = {
    user: {} as User,
    refreshUser: async () => {},
}

const AuthContext = createContext<authContextType>(authContextDefaultValues)

export const useAuth = () => {
    return useContext(AuthContext)
}

type Props = {
    children: ReactNode
}

export const AuthProvider = ({ children }: Props) => {
    const [user, setUser] = useState<User>({} as User)

    const fetchUser = async () => {
        return fetch(`/api/get_me`)
            .then((res) => (res.ok ? res.json() : null))
            .then((userJson) => {
                if (userJson) setUser(userJson)
            })
    }

    useEffect(() => {
        fetchUser()
    }, [])

    const value = { user, refreshUser: fetchUser }

    return (
        <>
            <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
        </>
    )
}
