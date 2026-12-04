export type Role = 'DESIGNER' | 'REVIEWER' | 'MARKETING'

export interface SessionUser {
  id: string
  name: string
  email: string
  role: Role
  organisation: { id: string; name: string; slug: string }
}

export interface SessionPayload {
  user: SessionUser
  accessToken: string
}

// Where each role lands after login. Purely a UX convenience: the backend
// enforces the real permissions on every request.
export const ROLE_HOME: Record<Role, string> = {
  DESIGNER: '/designer',
  REVIEWER: '/reviewer',
  MARKETING: '/marketing',
}

export const ROLE_LABEL: Record<Role, string> = {
  DESIGNER: 'Designer',
  REVIEWER: 'Reviewer',
  MARKETING: 'Marketing',
}
