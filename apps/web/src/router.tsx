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
import { AcceptInvitePage } from '@/pages/AcceptInvitePage'
import { SectionPage } from '@/pages/SectionPage'
import { ContactDetailPage } from '@/features/contacts/ContactDetailPage'
import { ContactsPage } from '@/features/contacts/ContactsPage'
import { ProjectDetailPage } from '@/features/projects/ProjectDetailPage'
import { ProjectsPage } from '@/features/projects/ProjectsPage'
import { SettingsPage } from '@/features/settings/SettingsPage'

import { InvoiceDetailPage } from '@/features/invoices/InvoiceDetailPage'
import { InvoiceEditorPage } from '@/features/invoices/InvoiceEditorPage'
import { InvoicesPage } from '@/features/invoices/InvoicesPage'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { ReportsPage } from '@/features/reports/ReportsPage'
import { ActivityPage } from '@/features/activity/ActivityPage'
import { ExpensesPage } from '@/features/expenses/ExpensesPage'
import { BillDetailPage } from '@/features/payables/BillDetailPage'
import { BillsPage } from '@/features/payables/BillsPage'

const BUILT = new Set(['dashboard', 'projects', 'clients', 'vendors', 'settings', 'receivables', 'payables', 'expenses', 'reports', 'activity'])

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
      { path: '/invite/:orgId/:inviteId', element: <AcceptInvitePage /> },
      {
        path: '/o/:orgId',
        element: <OrgLayout />,
        children: [
          { index: true, element: <Navigate to="dashboard" replace /> },
          { path: 'dashboard', element: <DashboardPage /> },
          { path: 'reports', element: <ReportsPage /> },
          { path: 'activity', element: <ActivityPage /> },
          { path: 'projects', element: <ProjectsPage /> },
          { path: 'projects/:id', element: <ProjectDetailPage /> },
          { path: 'clients', element: <ContactsPage key="clients" kind="clients" /> },
          { path: 'clients/:id', element: <ContactDetailPage key="clients" kind="clients" /> },
          { path: 'vendors', element: <ContactsPage key="vendors" kind="vendors" /> },
          { path: 'vendors/:id', element: <ContactDetailPage key="vendors" kind="vendors" /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: 'receivables', element: <InvoicesPage /> },
          { path: 'receivables/new', element: <InvoiceEditorPage key="new" /> },
          { path: 'receivables/:id', element: <InvoiceDetailPage /> },
          { path: 'receivables/:id/edit', element: <InvoiceEditorPage /> },
          { path: 'payables', element: <BillsPage /> },
          { path: 'payables/:id', element: <BillDetailPage /> },
          { path: 'expenses', element: <ExpensesPage /> },
          ...ALL_NAV_ITEMS.filter((item) => !BUILT.has(item.path)).map((item) => ({
            path: item.path,
            element: <SectionPage item={item} />,
          })),
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
], { basename: import.meta.env.BASE_URL })
