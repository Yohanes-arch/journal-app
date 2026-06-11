import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  type ReactNode,
} from 'react'

type NavigationGuard = () => boolean

type NavigationGuardContextValue = {
  confirmNavigation: () => boolean
  registerGuard: (guard: NavigationGuard | null) => () => void
}

const NavigationGuardContext =
  createContext<NavigationGuardContextValue | null>(null)

export function NavigationGuardProvider({ children }: { children: ReactNode }) {
  const guardRef = useRef<NavigationGuard | null>(null)

  const registerGuard = useCallback((guard: NavigationGuard | null) => {
    guardRef.current = guard

    return () => {
      if (guardRef.current === guard) {
        guardRef.current = null
      }
    }
  }, [])

  const confirmNavigation = useCallback(() => {
    return guardRef.current ? guardRef.current() : true
  }, [])

  const value = useMemo(
    () => ({
      confirmNavigation,
      registerGuard,
    }),
    [confirmNavigation, registerGuard],
  )

  return (
    <NavigationGuardContext.Provider value={value}>
      {children}
    </NavigationGuardContext.Provider>
  )
}

export function useNavigationGuard() {
  const context = useContext(NavigationGuardContext)

  if (!context) {
    throw new Error('useNavigationGuard must be used inside NavigationGuardProvider')
  }

  return context
}
