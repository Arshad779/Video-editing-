/**
 * Dirty Dozen Security Rule Verification Matrix for ReelStudio
 * Matches security_spec.md and firestore.rules invariants.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  authUid: string | null;
  emailVerified: boolean;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read',
    operation: 'get',
    path: '/users/userA/projects/proj1',
    authUid: null,
    emailVerified: false,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email write',
    operation: 'create',
    path: '/users/userA',
    authUid: 'userA',
    emailVerified: false,
    payload: { uid: 'userA', email: 'a@example.com', displayName: 'A' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-tenant profile read',
    operation: 'get',
    path: '/users/userA',
    authUid: 'userB',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-tenant project list',
    operation: 'list',
    path: '/users/userA/projects',
    authUid: 'userB',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity spoofing on project create',
    operation: 'create',
    path: '/users/userA/projects/proj1',
    authUid: 'userA',
    emailVerified: true,
    payload: { id: 'proj1', ownerId: 'userB', name: 'Spoof' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow field injection on user create',
    operation: 'create',
    path: '/users/userA',
    authUid: 'userA',
    emailVerified: true,
    payload: { uid: 'userA', email: 'a@example.com', displayName: 'A', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Shadow field injection on project update',
    operation: 'update',
    path: '/users/userA/projects/proj1',
    authUid: 'userA',
    emailVerified: true,
    payload: { name: 'Updated', role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Immutable ownerId tampering',
    operation: 'update',
    path: '/users/userA/projects/proj1',
    authUid: 'userA',
    emailVerified: true,
    payload: { ownerId: 'userB' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client timestamp forgery',
    operation: 'update',
    path: '/users/userA/projects/proj1',
    authUid: 'userA',
    emailVerified: true,
    payload: { name: 'Forged', updatedAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Path ID poisoning',
    operation: 'create',
    path: '/users/userA/projects/bad$id!',
    authUid: 'userA',
    emailVerified: true,
    payload: { id: 'bad$id!', ownerId: 'userA', name: 'Poison' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Value type/size poisoning on project name',
    operation: 'update',
    path: '/users/userA/projects/proj1',
    authUid: 'userA',
    emailVerified: true,
    payload: { name: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Blanket root collection list',
    operation: 'list',
    path: '/users',
    authUid: 'userA',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
];
