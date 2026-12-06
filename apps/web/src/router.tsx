import { createBrowserRouter, Navigate } from 'react-router'
import { PublicOnly, RequireAuth } from '@/auth/guards'
import { ResetPasswordPage } from '@/auth/ResetPasswordPage'
import { SignInPage } from '@/auth/SignInPage'
import { SignUpPage } from '@/auth/SignUpPage'
import { ALL_NAV_ITEMS } from '@/layout/nav'
import { OrgLayout } from '@/org/OrgLayout'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { OnboardingPage } from '@/pages/OnboardingPage'
import { RootRedirect } from '@/pages/RootRedirect'
import { SectionPage } from '@/pages/SectionPage'

export const router = createBrowserRouter([
  {
    element: <PublicOnly />,
    children: [
      { path: '/signin', element: <SignInPage /> },
      { path: '/signup', element: <SignUpPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      { path: '/', element: <RootRedirect /> },
      { path: '/onboarding', element: <OnboardingPage /> },
      {
        path: '/o/:orgId',
        element: <OrgLayout />,
        children: [
          { index: true, element: <Navigate to="dashboard" replace /> },
          ...ALL_NAV_ITEMS.map((item) => ({ path: item.path, element: <SectionPage item={item} /> })),
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
])
