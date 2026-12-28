import { useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { authApi } from '@/services/api';
import { useAuth } from '@/hooks/useAuth';
import type { User, UserRole } from '@/types';
import {
  DataCard,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  SectionHeader,
  StatusBadge,
  SuccessNotice,
} from '@/components/common/UI';

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('INVESTIGATOR');

  const loadUsers = async () => {
    setLoading(true);
    setError('');
    try {
      const list = await authApi.listUsers();
      setUsers(list);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser?.role === 'ADMIN') {
      loadUsers();
    } else {
      setLoading(false);
    }
  }, [currentUser?.role]);

  if (currentUser?.role !== 'ADMIN') {
    return (
      <EmptyState
        title="Administrator Access Required"
        description="User management is restricted to ADMIN accounts."
      />
    );
  }

  const handleCreate = async () => {
    setError('');
    try {
      await authApi.createUser({ full_name: fullName, email, password, role });
      setShowCreate(false);
      setFullName('');
      setEmail('');
      setPassword('');
      setSuccess('User account provisioned.');
      await loadUsers();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to create user.');
    }
  };

  const toggleActive = async (u: User) => {
    try {
      await authApi.updateUser(u.id, { is_active: !u.is_active });
      await loadUsers();
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Failed to update user.');
    }
  };

  if (loading) return <LoadingSkeleton rows={4} />;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="User Management"
        subtitle="Provision investigator and administrator accounts with role-based access control."
        action={
          <button onClick={() => setShowCreate(true)} className="btn-olive">
            <UserPlus className="w-3.5 h-3.5" />
            Add User
          </button>
        }
      />

      {error && <ErrorState message={error} onRetry={loadUsers} />}
      {success && <SuccessNotice message={success} onDismiss={() => setSuccess('')} />}

      <DataCard title={`Registered Users (${users.length})`}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="text-[11px] uppercase tracking-wider text-ink-muted border-b border-border">
              <tr>
                <th className="py-2.5 pr-4">Name</th>
                <th className="py-2.5 pr-4">Email</th>
                <th className="py-2.5 pr-4">Role</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pr-4 font-medium text-ink-primary">{u.full_name}</td>
                  <td className="py-2.5 pr-4 font-mono text-[12px] text-ink-secondary">
                    {u.email}
                  </td>
                  <td className="py-2.5 pr-4">
                    <StatusBadge status={u.role} />
                  </td>
                  <td className="py-2.5 pr-4">
                    <StatusBadge status={u.is_active ? 'ACTIVE' : 'DISABLED'} />
                  </td>
                  <td className="py-2.5 text-right">
                    {u.id !== currentUser?.id && (
                      <button
                        onClick={() => toggleActive(u)}
                        className="btn-ghost py-1 px-2.5 text-xs"
                      >
                        {u.is_active ? 'Disable' : 'Enable'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DataCard>

      {showCreate && (
        <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" className="card-elevated p-6 w-full max-w-md space-y-4">
            <h3 className="text-[16px] font-semibold text-ink-primary">Provision User</h3>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Full name"
              className="input-fintech w-full"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              className="input-fintech w-full"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 8 chars)"
              className="input-fintech w-full"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="input-fintech w-full"
            >
              <option value="INVESTIGATOR">INVESTIGATOR</option>
              <option value="ADMIN">ADMIN</option>
            </select>
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowCreate(false)} className="btn-ghost">
                Cancel
              </button>
              <button onClick={handleCreate} className="btn-olive">
                Create User
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
