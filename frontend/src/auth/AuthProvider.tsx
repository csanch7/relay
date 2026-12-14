import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { AuthContext } from './AuthContext'
import type { SessionResponse } from '../api/contracts'
import { checkSession } from '../services/authService'

const signedOutSession: SessionResponse = {
  authenticated: false,
  admin: false,
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionResponse>(signedOutSession)
  const [isCheckingSession, setIsCheckingSession] = useState(true)

  const refreshSession = useCallback(async () => {
    setIsCheckingSession(true)

    try {
      const nextSession = await checkSession()
      setSession(nextSession)
      return nextSession
    } catch {
      setSession(signedOutSession)
      return signedOutSession
    } finally {
      setIsCheckingSession(false)
    }
  }, [])

  const markSignedOut = useCallback(() => {
    setSession(signedOutSession)
    setIsCheckingSession(false)
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    checkSession(controller.signal)
      .then((nextSession) => {
        if (!controller.signal.aborted) setSession(nextSession)
      })
      .catch(() => {
        if (!controller.signal.aborted) setSession(signedOutSession)
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsCheckingSession(false)
      })

    return () => controller.abort()
  }, [])

  const value = useMemo(
    () => ({
      ...session,
      isCheckingSession,
      refreshSession,
      markSignedOut,
    }),
    [isCheckingSession, markSignedOut, refreshSession, session],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
